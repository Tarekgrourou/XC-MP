"""Adds album artwork to the generated test library (Stage 5B), with an expected-outcome manifest.

Dev-time fixture tool (Pillow), not part of the app. Writes only inside the test library (marker-checked).
  python scripts/testlib/art.py D:\\XCMP-TestLib

Per album folder (one album per folder only, deterministic by seed):
  ~40 % a folder image (cover.jpg / folder.jpg, 500-1000 px), ~20 % an embedded front cover in the first FLAC track,
  the rest no art. Edge cases, one album each unless noted:
  corrupt (garbage cover.jpg, no embedded)          -> none
  corrupt-folder+embedded (garbage cover.jpg + FLAC) -> embedded
  nonsquare (folder.png 1200x700)                   -> folder
  progressive (progressive cover.jpg 800 px)        -> folder
  onepixel (cover.jpg 1x1)                          -> none  (below the 16 px minimum)
  oversized (cover.jpg 9000x9000)                   -> none  (above the 8000 px decode limit)
  big3000 (cover.jpg 3000x3000, 12 albums)          -> folder
  webp (front.webp 700 px)                          -> folder
Writes <lib>/art-manifest.json: { album dir: { "expect": kind, "case": name } }.
"""

import io
import json
import os
import random
import struct
import sys

from PIL import Image, ImageDraw

lib = sys.argv[1]
if not os.path.exists(os.path.join(lib, ".xcmp-testlib")):
    sys.exit("not a test library (marker missing)")
out_path = os.path.join(lib, "art-manifest.json")
if os.path.exists(out_path):
    sys.exit("art already added (art-manifest.json exists)")

m = json.load(open(os.path.join(lib, "manifest.json"), encoding="utf-8"))
dirs = {}
for a in m["albums"]:
    dirs.setdefault(a["dir"], []).append(a)
single = sorted(d for d, al in dirs.items() if len(al) == 1 and os.path.isdir(d))
rnd = random.Random(5)


def picture(seed, w, h):
    r = random.Random(seed)
    base = tuple(r.randrange(40, 220) for _ in range(3))
    img = Image.new("RGB", (w, h), base)
    d = ImageDraw.Draw(img)
    for _ in range(6):
        c = tuple(r.randrange(0, 256) for _ in range(3))
        x0, y0 = r.randrange(0, w), r.randrange(0, h)
        d.rectangle([x0, y0, x0 + r.randrange(w // 8 + 1, w // 2 + 2), y0 + r.randrange(h // 8 + 1, h // 2 + 2)], fill=c)
    return img


def jpeg_bytes(img, progressive=False, quality=80):
    b = io.BytesIO()
    img.save(b, "JPEG", quality=quality, progressive=progressive)
    return b.getvalue()


def embed_flac(path, data, w, h):
    """Insert a PICTURE block (front cover) after STREAMINFO."""
    raw = open(path, "rb").read()
    if raw[:4] != b"fLaC":
        return False
    hdr = raw[4]
    si_len = int.from_bytes(raw[5:8], "big")
    si_end = 8 + si_len
    si_last = hdr & 0x80
    mime = b"image/jpeg"
    body = struct.pack(">II", 3, len(mime)) + mime + struct.pack(">I", 0) + struct.pack(">IIIII", w, h, 24, 0, len(data)) + data
    pic_hdr = bytes([(0x80 if si_last else 0) | 6]) + len(body).to_bytes(3, "big")
    first = bytes([hdr & 0x7F]) + raw[5:si_end]
    open(path, "wb").write(b"fLaC" + first + pic_hdr + body + raw[si_end:])
    return True


def first_track(d):
    return sorted(dirs[d][0]["paths"])[0]


manifest = {}
flac_first = [d for d in single if first_track(d).lower().endswith(".flac")]
rnd.shuffle(single)
used = set()


def take(pool):
    for d in pool:
        if d not in used:
            used.add(d)
            return d
    raise SystemExit("ran out of albums")


def put(d, name, data):
    open(os.path.join(d, name), "wb").write(data)


# ---------- edge cases ----------
d = take(single); put(d, "cover.jpg", os.urandom(4096)); manifest[d] = {"expect": "none", "case": "corrupt"}  # nothing embedded here
d = take(flac_first); put(d, "cover.jpg", b"\xff\xd8\xff" + os.urandom(2000))
img = picture(1, 600, 600); embed_flac(first_track(d), jpeg_bytes(img), 600, 600)
manifest[d] = {"expect": "embedded", "case": "corrupt-folder+embedded"}
d = take(single); picture(2, 1200, 700).save(os.path.join(d, "folder.png")); manifest[d] = {"expect": "folder", "case": "nonsquare"}
d = take(single); put(d, "cover.jpg", jpeg_bytes(picture(3, 800, 800), progressive=True)); manifest[d] = {"expect": "folder", "case": "progressive"}
d = take(single); put(d, "cover.jpg", jpeg_bytes(Image.new("RGB", (1, 1), (200, 30, 30)))); manifest[d] = {"expect": "none", "case": "onepixel"}
d = take(single); put(d, "cover.jpg", jpeg_bytes(Image.new("RGB", (9000, 9000), (30, 60, 90)), quality=50)); manifest[d] = {"expect": "none", "case": "oversized"}
for i in range(12):
    d = take(single); put(d, "cover.jpg", jpeg_bytes(picture(100 + i, 3000, 3000), quality=85)); manifest[d] = {"expect": "folder", "case": "big3000"}
d = take(single); picture(4, 700, 700).save(os.path.join(d, "front.webp"), "WEBP", quality=80); manifest[d] = {"expect": "folder", "case": "webp"}

# ---------- bulk ----------
n_folder = n_embed = 0
for i, d in enumerate(single):
    if d in used:
        continue
    r = rnd.random()
    if r < 0.40:
        size = rnd.choice([500, 600, 800, 1000])
        put(d, rnd.choice(["cover.jpg", "folder.jpg"]), jpeg_bytes(picture(1000 + i, size, size)))
        manifest[d] = {"expect": "folder", "case": "bulk"}
        n_folder += 1
    elif r < 0.60 and first_track(d).lower().endswith(".flac"):
        img = picture(5000 + i, 500, 500)
        if embed_flac(first_track(d), jpeg_bytes(img), 500, 500):
            manifest[d] = {"expect": "embedded", "case": "bulk"}
            n_embed += 1
    else:
        manifest[d] = {"expect": "none", "case": "bulk"}
    used.add(d)

json.dump(manifest, open(out_path, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
print(json.dumps({"albumsWithOwnFolder": len(single), "folder": n_folder, "embedded": n_embed, "edgeCases": 19, "manifest": out_path}))
