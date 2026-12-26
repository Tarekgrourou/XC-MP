# Layout L5 gate: docs/layout-after/<target>.png = the app at 1920 with the queue open for each docs/layout-target
# screen, plus <target>-pair.png (target left, app right, same height). Reads the audit shots from argv[1].
#   python scripts/layout-after-sheets.py <audit folder>
import shutil
import sys
from pathlib import Path

from PIL import Image, ImageDraw

root = Path(__file__).resolve().parent.parent.parent
audit = Path(sys.argv[1])
target = root / "docs/layout-target"
after = root / "docs/layout-after"
after.mkdir(parents=True, exist_ok=True)
PAIRS = {
    "S1-Browse-Genres": "browse-genres",
    "S2-Browse-Decades": "browse-decades",
    "S3-Album": "album",
    "S4-Artist": "artist",
    "S5-Playlist": "playlist",
    "S6-Genre": "genre",
    "S7-Favorites": "favorites-overview",
    "S8-TrackLists": "favorites-loved",
    "T4-CommandBar": "albums-grid",
}
H = 900
for name, page in PAIRS.items():
    shot = audit / f"{page}-1920q.png"
    shutil.copyfile(shot, after / f"{name}.png")
    a = Image.open(target / f"{name}.png").convert("RGB")
    b = Image.open(shot).convert("RGB")
    a = a.resize((round(a.width * H / a.height), H))
    b = b.resize((round(b.width * H / b.height), H))
    pad = 24
    sheet = Image.new("RGB", (a.width + b.width + pad * 3, H + pad * 3), "white")
    d = ImageDraw.Draw(sheet)
    d.text((pad, 6), f"{name} · target", fill="black")
    d.text((a.width + pad * 2, 6), f"{name} · app ({page}, 1920 queue open)", fill="black")
    sheet.paste(a, (pad, pad * 2))
    sheet.paste(b, (a.width + pad * 2, pad * 2))
    sheet.save(after / f"{name}-pair.png", optimize=True)
    print(name, "←", page)
