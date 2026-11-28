"""Açılış filminin kontakt sayfası: boot-film.plan.mjs'in yazdığı kareleri aşama aşama dizer.

    python scripts/ui/film-sheet.py .shots/acilis-film/once

Her aşamadan en çok 12 kare (eşit aralıklı), üstünde aşama adı ve milisaniye. Çıktı:
<klasör>/kontakt-<aşama>.jpg ve hepsini alt alta koyan <klasör>/kontakt.jpg.
"""
import glob
import os
import sys

from PIL import Image, ImageDraw

root = sys.argv[1]
frames = sorted(glob.glob(os.path.join(root, 'kare', '*.jpg')))
phases = {}
for f in frames:
    base = os.path.basename(f)[:-4]
    phase, ms = base.rsplit('-', 1)
    phases.setdefault(phase, []).append((int(ms), f))

W, H, COLS = 384, 216, 6
strips = []
for phase, items in sorted(phases.items()):
    items.sort()
    n = min(12, len(items))
    pick = [items[round(i * (len(items) - 1) / max(1, n - 1))] for i in range(n)] if n > 1 else items
    rows = (len(pick) + COLS - 1) // COLS
    sheet = Image.new('RGB', (W * COLS, H * rows + 22), (12, 12, 12))
    draw = ImageDraw.Draw(sheet)
    draw.text((6, 4), f'{phase}  ({len(items)} kare)', fill=(255, 220, 120))
    for i, (ms, f) in enumerate(pick):
        im = Image.open(f).convert('RGB').resize((W, H))
        ImageDraw.Draw(im).text((5, 5), f'{ms} ms', fill=(255, 255, 0))
        sheet.paste(im, ((i % COLS) * W, 22 + (i // COLS) * H))
    sheet.save(os.path.join(root, f'kontakt-{phase}.jpg'), quality=82)
    strips.append(sheet)

if strips:
    total = Image.new('RGB', (W * COLS, sum(s.height for s in strips)), (0, 0, 0))
    y = 0
    for s in strips:
        total.paste(s, (0, y))
        y += s.height
    total.save(os.path.join(root, 'kontakt.jpg'), quality=80)
print(root, {k: len(v) for k, v in phases.items()})
