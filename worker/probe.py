"""One-off: look inside the public Himawari-9 bucket so the real worker is built on facts, not guesses."""
import datetime as dt, re, sys, urllib.parse, urllib.request, xml.etree.ElementTree as ET

BUCKET = "https://noaa-himawari9.s3.amazonaws.com/"
NS = {"s": "http://s3.amazonaws.com/doc/2006-03-01/"}

def ls(prefix="", delim="/", max_keys=1000, start_after=None):
    q = {"list-type": "2", "prefix": prefix, "delimiter": delim, "max-keys": str(max_keys)}
    if start_after: q["start-after"] = start_after
    with urllib.request.urlopen(BUCKET + "?" + urllib.parse.urlencode(q), timeout=60) as r:
        root = ET.fromstring(r.read())
    prefixes = [p.find("s:Prefix", NS).text for p in root.findall("s:CommonPrefixes", NS)]
    keys = [(k.find("s:Key", NS).text, int(k.find("s:Size", NS).text)) for k in root.findall("s:Contents", NS)]
    return prefixes, keys

print("== top level")
tops, keys = ls()
print(tops, keys[:5])
for t in tops:
    if "L2" in t or "Cloud" in t:
        print("== inside", t)
        p, k = ls(t)
        print(p[:20], k[:5])

now = dt.datetime.utcnow() - dt.timedelta(hours=1)
for prod in [t for t in tops if "L2" in t]:
    d = f"{prod}{now:%Y/%m/%d/%H%M}/"
    base = f"{prod}{now:%Y/%m/%d/}"
    p, k = ls(base)
    print("== day", base, p[:6], k[:3])
    if p:
        hour = [x for x in p if x.split("/")[-2].startswith(f"{now:%H}")]
        sub = (hour or p)[0]
        _, files = ls(sub, delim="")
        print("== files in", sub)
        for f, s in files[:40]: print(f, s)

print("== L1b sample")
p, k = ls(f"AHI-L1b-FLDK/{now:%Y/%m/%d/%H}00/", delim="")
for f, s in k[:6]: print(f, s)
print("total keys in that folder (first page):", len(k))
