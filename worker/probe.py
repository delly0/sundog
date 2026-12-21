"""One-off: inspect the real Himawari L2 cloud files (variables, grid, cloud type codes) using byte-range reads."""
import datetime as dt, urllib.parse, urllib.request, xml.etree.ElementTree as ET
import fsspec, h5py, numpy as np

BUCKET = "https://noaa-himawari9.s3.amazonaws.com/"
NS = {"s": "http://s3.amazonaws.com/doc/2006-03-01/"}

def keys(prefix):
    q = urllib.parse.urlencode({"list-type": "2", "prefix": prefix})
    with urllib.request.urlopen(BUCKET + "?" + q, timeout=60) as r:
        return [k.find("s:Key", NS).text for k in ET.fromstring(r.read()).findall("s:Contents", NS)]

now = dt.datetime.now(dt.timezone.utc) - dt.timedelta(minutes=40)
slot = now.replace(minute=now.minute // 10 * 10)
files = keys(f"AHI-L2-FLDK-Clouds/{slot:%Y/%m/%d/%H%M}/")
print(files)
for key in files:
    if "CMSK" in key: continue
    print("\n=====", key.split("/")[-1][:12])
    with fsspec.open(BUCKET + key, "rb") as f, h5py.File(f, "r") as h:
        print("file attrs:", {k: str(v)[:80] for k, v in list(h.attrs.items())[:25]})
        def show(name, obj):
            if isinstance(obj, h5py.Dataset):
                a = {k: (v.tolist() if hasattr(v, "tolist") else v) for k, v in obj.attrs.items() if k in ("long_name","units","flag_values","flag_meanings","scale_factor","add_offset","_FillValue","valid_range","coordinates","grid_mapping")}
                print(name, obj.shape, obj.dtype, "chunks", obj.chunks, a)
        h.visititems(show)
