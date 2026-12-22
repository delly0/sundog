"""Sundog satellite worker.

Reads NOAA's Himawari-9 level-2 cloud products from the public AWS bucket (no account), crops a small box around
each saved place using byte-range reads, summarises what sits overhead, and posts a few kilobytes to Convex.

    python worker/himawari.py --dry     print the result instead of posting

Products used (every 10 minutes, full disk, day and night):
  AHI-CPHS  CloudType      per-pixel type from infrared channels (fog, water, supercooled, mixed, opaque ice, cirrus, overlapping)
  AHI-CHGT  CldTopHght     cloud top height (m); CldOptDpth optical depth (daytime only); Latitude_Pc/Longitude_Pc parallax-corrected position
"""
import argparse, datetime as dt, json, math, os, sys, urllib.parse, urllib.request, xml.etree.ElementTree as ET
from pathlib import Path

import fsspec, h5py, numpy as np

BUCKET = "https://noaa-himawari9.s3.amazonaws.com/"
FALLBACK = "https://noaa-himawari8.s3.amazonaws.com/"
NS = {"s": "http://s3.amazonaws.com/doc/2006-03-01/"}
SUB_LON = 140.7  # Himawari-9 sub-satellite longitude
HALF = 28        # pixels (2 km each) either side of the place: a 56 km radius box

# NOAA CloudType codes (valid range 0..8).
CODES = {0: "clear", 1: "probably clear", 2: "fog", 3: "water", 4: "supercooled water", 5: "mixed", 6: "opaque ice", 7: "cirrus", 8: "overlapping"}
HIGH, MID = 6500.0, 2500.0  # cloud-top height bands, metres


def list_keys(base: str, prefix: str) -> list[str]:
    q = urllib.parse.urlencode({"list-type": "2", "prefix": prefix})
    with urllib.request.urlopen(base + "?" + q, timeout=60) as r:
        return [k.find("s:Key", NS).text for k in ET.fromstring(r.read()).findall("s:Contents", NS)]


def latest_slot(base: str) -> tuple[dt.datetime, dict[str, str]] | None:
    """Newest 10-minute slot that has both products."""
    now = dt.datetime.now(dt.timezone.utc)
    t = (now - dt.timedelta(minutes=25)).replace(second=0, microsecond=0)
    t = t.replace(minute=t.minute // 10 * 10)
    for _ in range(18):
        keys = list_keys(base, f"AHI-L2-FLDK-Clouds/{t:%Y/%m/%d/%H%M}/")
        found = {k.split("/")[-1].split("_")[0].replace("AHI-", ""): k for k in keys}
        if "CPHS" in found and "CHGT" in found:
            return t, found
        t -= dt.timedelta(minutes=10)
    return None


def scan_angles(lat: float, lon: float) -> tuple[float, float]:
    """Geostationary scan angles (radians) for a point, CGMS formulation."""
    a, b, H = 6378137.0, 6356752.3142, 42164160.0
    phi = math.atan((b * b) / (a * a) * math.tan(math.radians(lat)))
    e2 = 1 - (b * b) / (a * a)
    re = b / math.sqrt(1 - e2 * math.cos(phi) ** 2)
    dl = math.radians(lon - SUB_LON)
    r1 = H - re * math.cos(phi) * math.cos(dl)
    r2 = -re * math.cos(phi) * math.sin(dl)
    r3 = re * math.sin(phi)
    rn = math.sqrt(r1 * r1 + r2 * r2 + r3 * r3)
    return math.atan(-r2 / r1), math.asin(-r3 / rn)


def haversine_m(lat1, lon1, lat2, lon2):
    p1, p2 = np.radians(lat1), np.radians(lat2)
    dphi, dl = p2 - p1, np.radians(lon2 - lon1)
    h = np.sin(dphi / 2) ** 2 + np.cos(p1) * np.cos(p2) * np.sin(dl / 2) ** 2
    return 2 * 6371000.0 * np.arcsin(np.sqrt(h))


def locate(h: h5py.File, lat: float, lon: float) -> tuple[int, int, float]:
    """Row and column of the pixel nearest a place.

    The files' own x and y arrays are empty, so use JMA's published formula for the 2 km full-disk grid
    (COFF = LOFF = 2750.5, CFAC = LFAC = 20466275), then check against the file's Latitude and Longitude
    arrays and nudge to the nearest pixel.
    """
    sx, sy = scan_angles(lat, lon)
    k = 20466275 / 65536  # pixels per degree of scan angle
    col = int(round(2750.5 + math.degrees(sx) * k - 1))
    row = int(round(2750.5 + math.degrees(sy) * k - 1))
    n = 8
    r1, r2, c1, c2 = max(0, row - n), min(5500, row + n + 1), max(0, col - n), min(5500, col + n + 1)
    la = h["Latitude"][r1:r2, c1:c2].astype(float)
    lo = h["Longitude"][r1:r2, c1:c2].astype(float)
    ok = (la > -90) & (la < 90) & (lo > -180) & (lo < 180)
    if not ok.any():
        return row, col, 1e12
    d = np.where(ok, haversine_m(lat, lon, np.where(ok, la, 0), np.where(ok, lo, 0)), 1e12)
    i, j = np.unravel_index(int(np.argmin(d)), d.shape)
    print(f"  guess row {row} col {col}; nearest pixel row {r1 + i} col {c1 + j}, {d[i, j] / 1000:.2f} km from the place", file=sys.stderr)
    return r1 + int(i), c1 + int(j), float(d[i, j])


def family(code: int, height: float, cod: float) -> str | None:
    """Sort a pixel into one of the six Sundog cloud types from cloud-top height and optical depth.

    Follows the ISCCP idea in the plan: height band (high, middle, low) by thickness (thin, medium, thick). The NOAA pixel
    type is used only to drop clear sky; the satellite's own phase labels do not line up with cloud genera.
    Optical depth is daytime only, so at night thickness is unknown and the safer, thinner name is used.
    """
    if code in (0, 1):
        return None
    thick = None if math.isnan(cod) else cod
    if height >= HIGH:
        if thick is not None and thick >= 15 and height >= 10000:
            return "cumulonimbus"  # deep, thick, very high top
        return "cirro"
    if height >= MID:
        return "nimbo" if (thick is not None and thick >= 15) else "alto"
    if thick is not None and thick >= 15:
        return "nimbo"
    return "water-low"  # cumulo or strato, decided over the whole box


def layer(height: float) -> str:
    return "high" if height >= HIGH else "mid" if height >= MID else "low"


def read_box(url_cphs: str, url_chgt: str, place: dict) -> dict:
    with fsspec.open(url_cphs, "rb") as f1, h5py.File(f1, "r") as ph, fsspec.open(url_chgt, "rb") as f2, h5py.File(f2, "r") as hg:
        r0, c0, off = locate(ph, place["lat"], place["lon"])
        if off > 6000:
            raise RuntimeError(f"{place['slug']}: nearest pixel is {off/1000:.1f} km away, projection not understood")
        r1, r2 = max(0, r0 - HALF), min(5500, r0 + HALF + 1)
        c1, c2 = max(0, c0 - HALF), min(5500, c0 + HALF + 1)
        s = (slice(r1, r2), slice(c1, c2))
        ctype = ph["CloudType"][s].astype(int)
        lat, lon = ph["Latitude"][s].astype(float), ph["Longitude"][s].astype(float)
        hgt = hg["CldTopHght"][s].astype(float)
        cod = hg["CldOptDpth"][s].astype(float)
        latpc, lonpc = hg["Latitude_Pc"][s].astype(float), hg["Longitude_Pc"][s].astype(float)
    hgt[hgt < -900] = np.nan
    cod[cod < -900] = np.nan
    cloudy = ctype >= 2
    # cloud pixels use their parallax-corrected position (where the cloud really is), others the grid position
    use_pc = cloudy & (latpc > -900) & (lonpc > -900)
    la = np.where(use_pc, latpc, lat)
    lo = np.where(use_pc, lonpc, lon)
    dist = haversine_m(place["lat"], place["lon"], la, lo)

    # A person sees cloud out to roughly its height over the tangent of the viewing angle (about 25 degrees), so high cloud
    # counts from further away than low cloud. Weight falls off linearly with distance.
    reach = np.where(cloudy, np.clip(np.nan_to_num(hgt, nan=3000.0) / math.tan(math.radians(25)), 8000, 55000), 25000)
    w = np.clip(1 - dist / reach, 0, None)
    total = float(w.sum())
    if total <= 0:
        raise RuntimeError("no pixels in range")

    fam = np.empty(ctype.shape, dtype=object)
    for i in range(ctype.shape[0]):
        for j in range(ctype.shape[1]):
            fam[i, j] = family(int(ctype[i, j]), float(hgt[i, j]) if not math.isnan(hgt[i, j]) else 3000.0, float(cod[i, j]))

    low_mask = (fam == "water-low") & (dist < 20000)
    flat = False
    if low_mask.sum() >= 20:
        cover = float(w[low_mask].sum() / max(w[dist < 20000].sum(), 1e-9))
        flat = cover >= 0.85 and float(np.nanstd(hgt[low_mask])) < 400
    shares: dict[str, float] = {}
    layers = {"high": 0.0, "mid": 0.0, "low": 0.0}
    for k in set(fam.flatten()):
        if k is None:
            continue
        name = ("strato" if flat else "cumulo") if k == "water-low" else k
        m = fam == k
        shares[name] = shares.get(name, 0.0) + float(w[m].sum() / total * 100)
    for i, j in zip(*np.where(cloudy)):
        hv = hgt[i, j]
        layers[layer(3000.0 if math.isnan(hv) else float(hv))] += float(w[i, j] / total * 100)
    cloud_share = float(w[cloudy].sum() / total * 100)
    stats = {}
    for code in sorted(set(ctype.flatten().tolist())):
        m = ctype == code
        stats[CODES.get(code, str(code))] = {"pixels": int(m.sum()), "medianHeightM": None if np.isnan(hgt[m]).all() else round(float(np.nanmedian(hgt[m]))), "medianOpticalDepth": None if np.isnan(cod[m]).all() else round(float(np.nanmedian(cod[m])), 1)}
    return {
        "slug": place["slug"],
        "cloudShare": round(cloud_share, 1),
        "types": sorted(({"type": k, "share": round(v, 1)} for k, v in shares.items() if v >= 1), key=lambda t: -t["share"]),
        "layers": {k: round(v, 1) for k, v in layers.items()},
        "pixels": int(ctype.size),
        "locateErrorKm": round(off / 1000, 1),
        "_diagnostics": stats,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", action="store_true")
    args = ap.parse_args()
    places = json.loads((Path(__file__).parent / "places.json").read_text())
    base, slot = BUCKET, latest_slot(BUCKET)
    if slot is None:
        base, slot = FALLBACK, latest_slot(FALLBACK)  # Himawari-8 as the older backup, per the plan
    if slot is None:
        print("no satellite data found; the site falls back to forecast layers", file=sys.stderr)
        sys.exit(0)
    t, files = slot
    results = [read_box(base + files["CPHS"], base + files["CHGT"], p) for p in places]
    # Cloud an hour ahead, using the same slide-it-along method as backtest.py (BUCKET only).
    if base == BUCKET:
        from backtest import frame, motion, share
        for r, p in zip(results, places):
            try:
                dy, dx = motion(frame(t - dt.timedelta(minutes=30), p), now := frame(t, p))
                wind = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"]
                came = round(float(np.degrees(np.arctan2(-dx, dy))) / 45) % 8
                r["soon"] = {"now": share(now), "later": share(now, dy * 2, dx * 2), "from": wind[came] if dx or dy else ""}
            except Exception as e:
                print("no nowcast", p["slug"], e)
    payload = {"slot": t.isoformat(), "source": "himawari9-noaa-l2" if base == BUCKET else "himawari8-noaa-l2", "places": [{k: v for k, v in r.items() if not k.startswith("_")} for r in results]}
    if args.dry:
        print(json.dumps({**payload, "diagnostics": {r["slug"]: r["_diagnostics"] for r in results}}, indent=1))
        return
    url, token = os.environ["CONVEX_SITE_URL"].rstrip("/") + "/worker/sky", os.environ["WORKER_TOKEN"]
    req = urllib.request.Request(url, data=json.dumps(payload).encode(), headers={"content-type": "application/json", "authorization": f"Bearer {token}"}, method="POST")
    with urllib.request.urlopen(req, timeout=60) as r:
        print("posted", r.status, r.read().decode()[:200])


if __name__ == "__main__":
    main()
