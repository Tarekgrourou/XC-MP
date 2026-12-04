"""Adds embedded lyrics (Vorbis LYRICS comments) to some FLAC files of the generated test library (Stage 5C).

Dev-time fixture tool, test library only (marker-checked). Writes <lib>/lyrics-manifest.json: { path: case }.
  python scripts/testlib/lyrics.py D:\\XCMP-TestLib

Cases: plain text (8 files), LRC timed (8), LRC with [offset:] and [ti:]/[ar:] tags (2), empty tag (1), very long
plain text (1, about 48 KB). Timed lines run from 0:02 to 0:47.
"""

import json
import os
import random
import struct
import sys

lib = sys.argv[1]
if not os.path.exists(os.path.join(lib, ".xcmp-testlib")):
    sys.exit("not a test library (marker missing)")
out_path = os.path.join(lib, "lyrics-manifest.json")
if os.path.exists(out_path):
    sys.exit("lyrics already added (lyrics-manifest.json exists)")

m = json.load(open(os.path.join(lib, "manifest.json"), encoding="utf-8"))
flacs = sorted(p for a in m["albums"] for p in a["paths"] if p.lower().endswith(".flac") and os.path.isfile(p))
rnd = random.Random(11)
rnd.shuffle(flacs)


def add_comment(path, key, value):
    raw = open(path, "rb").read()
    if raw[:4] != b"fLaC":
        return False
    pos = 4
    while True:
        hdr = raw[pos]
        last = hdr & 0x80
        kind = hdr & 0x7F
        length = int.from_bytes(raw[pos + 1:pos + 4], "big")
        if kind == 4:  # VORBIS_COMMENT
            body = raw[pos + 4:pos + 4 + length]
            vlen = struct.unpack("<I", body[:4])[0]
            vendor = body[4:4 + vlen]
            count = struct.unpack("<I", body[4 + vlen:8 + vlen])[0]
            rest = body[8 + vlen:]
            entry = f"{key}={value}".encode("utf-8")
            new_body = struct.pack("<I", vlen) + vendor + struct.pack("<I", count + 1) + rest + struct.pack("<I", len(entry)) + entry
            if len(new_body) >= 1 << 24:
                return False
            new_hdr = bytes([last | 4]) + len(new_body).to_bytes(3, "big")
            open(path, "wb").write(raw[:pos] + new_hdr + new_body + raw[pos + 4 + length:])
            return True
        if last:
            return False
        pos += 4 + length


LINES = ["Salt on the window", "the harbour lights go out", "", "we kept the radio low", "and sang along anyway",
         "copper morning", "nobody waking yet", "", "hold the line", "hold the line until the tide comes in"]


def lrc(offset=None, tags=False):
    out = []
    if tags:
        out += ["[ti:Test song]", "[ar:Test artist]"]
    if offset is not None:
        out.append(f"[offset:{offset}]")
    t = 2.0
    for line in LINES:
        out.append(f"[{int(t // 60):02d}:{t % 60:05.2f}]{line}")
        t += 4.5
    return "\n".join(out)


plan = [("plain", "\n".join(LINES))] * 8 + [("lrc", lrc())] * 8 + [("lrc-offset-tags", lrc(500, True))] * 2 + [("empty", "")] + [
    ("long", "\n".join(f"line {i} " + "words " * 8 for i in range(1100)))
]
manifest = {}
for path in flacs:
    if not plan:
        break
    case, text = plan[0]
    if add_comment(path, "LYRICS", text):
        manifest[path] = case
        plan.pop(0)

json.dump(manifest, open(out_path, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
print(json.dumps({"files": len(manifest), "cases": sorted(set(manifest.values())), "manifest": out_path}))
