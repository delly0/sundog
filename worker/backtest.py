"""Plan step 1: does sliding the cloud along beat "no change" and the model forecast?"""
import datetime as dt, json, urllib.request
from pathlib import Path
import fsspec, h5py, numpy as np
from himawari import BUCKET, list_keys, locate

HALF, NEAR, LEADS = 150, 12, (1, 3)  # 2 km pixels; hours ahead

def frame(t, place):
    keys = [k for k in list_keys(BUCKET, f"AHI-L2-FLDK-Clouds/{t:%Y/%m/%d/%H%M}/") if "CPHS" in k]
    with fsspec.open(BUCKET + keys[0], "rb") as f, h5py.File(f, "r") as h:
        r, c, _ = locate(h, place["lat"], place["lon"])
        return h["CloudType"][r - HALF:r + HALF + 1, c - HALF:c + HALF + 1].astype(int) >= 2

def motion(a, b, reach=30):
    """Pixel shift over the interval that best lines up frame a with frame b."""
    core = slice(reach, -reach)
    def miss(d):
        return np.mean(np.roll(a, d, (0, 1))[core, core] != b[core, core])
    return min(((y, x) for y in range(-reach, reach + 1, 2) for x in range(-reach, reach + 1, 2)), key=miss)

def share(m, y=0, x=0):
    cy, cx = np.clip([HALF - y, HALF - x], NEAR, 2 * HALF - NEAR)
    return float(m[cy - NEAR:cy + NEAR + 1, cx - NEAR:cx + NEAR + 1].mean() * 100)

def model(t, place):
    url = (f"https://historical-forecast-api.open-meteo.com/v1/forecast?latitude={place['lat']}&longitude={place['lon']}"
           f"&hourly=cloud_cover&start_date={t:%Y-%m-%d}&end_date={t:%Y-%m-%d}")
    with urllib.request.urlopen(url, timeout=60) as r:
        return json.load(r)["hourly"]["cloud_cover"][t.hour]

def main():
    places = json.loads((Path(__file__).parent / "places.json").read_text())
    errors = {h: [] for h in LEADS}
    today = dt.datetime.now(dt.timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    for days in range(10, 375, 15):  # a year of dates, so every season
        for hour in (0, 4, 12):
            t = today - dt.timedelta(days=days) + dt.timedelta(hours=hour)
            for p in places:
                try:
                    before, now = frame(t - dt.timedelta(minutes=30), p), frame(t, p)
                    dy, dx = motion(before, now)
                    for h in LEADS:
                        later = t + dt.timedelta(hours=h)
                        truth = share(frame(later, p))
                        guesses = (share(now, dy * 2 * h, dx * 2 * h), share(now), model(later, p))
                        errors[h].append([abs(g - truth) for g in guesses])
                except Exception as e:
                    print("skipped", t, p["slug"], e)
        print("done", days, flush=True)
    for h, e in errors.items():
        if len(e) < 50:
            print(f"{h} h: only {len(e)} cases, not enough to judge")
            continue
        moved, same, mod = np.mean(e, axis=0)
        verdict = "PASS" if moved < min(same, mod) else "FAIL"
        print(f"{h} h, {len(e)} cases, mean error: moved {moved:.1f}, no change {same:.1f}, model {mod:.1f} -> {verdict}")

if __name__ == "__main__":
    main()
