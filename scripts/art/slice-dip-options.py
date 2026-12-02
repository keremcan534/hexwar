"""§21 diplomasi seçeneklerinin ikonları (2026-12-02, Codex gpt-6.2-sol).

Kaynak: assets/incoming/arayuz/diplomasi-secenek-ikon.webp — 4x3 eşit hücre, macenta zemin,
okuma sırası NAMES (son hücre boş). Çıktı assets/icons/diplomacy-photo/<ad>.png, 256x256,
eski diplomasi ikonlarıyla aynı biçim (art.js DIPLOMACY_FILE, `.png`). Macenta ayrıştırması
slice-sheets.py'nin unmix_magenta'sıdır (Codex zemini tam #FF00FF değil).

    python scripts/art/slice-dip-options.py
"""
import importlib.util
import os

import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(ROOT, 'assets', 'incoming', 'arayuz', 'diplomasi-secenek-ikon.webp')
OUT = os.path.join(ROOT, 'assets', 'icons', 'diplomacy-photo')
NAMES = ['trade', 'subsidy', 'arms', 'mediation', 'funding', 'propaganda', 'submission', 'neutrality',
         'minority', 'exchange', 'purchase']
COLS, ROWS, SIZE, FIT = 4, 3, 256, 244

spec = importlib.util.spec_from_file_location('slice_sheets', os.path.join(os.path.dirname(__file__), 'slice-sheets.py'))
sheets = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sheets)


def main():
    rgb = np.asarray(Image.open(SRC).convert('RGB'))
    f, a = sheets.unmix_magenta(rgb)
    h, w = a.shape
    cw, ch = w / COLS, h / ROWS
    for index, name in enumerate(NAMES):
        x0, y0 = int(index % COLS * cw), int(index // COLS * ch)
        x1, y1 = int(x0 + cw), int(y0 + ch)
        cell_a = a[y0:y1, x0:x1]
        ys, xs = np.nonzero(cell_a > 0.03)
        if not len(xs):
            raise SystemExit(f'{name}: boş hücre')
        bx0, bx1, by0, by1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
        rgba = np.dstack([f[y0:y1, x0:x1][by0:by1, bx0:bx1], cell_a[by0:by1, bx0:bx1] * 255]).astype(np.uint8)
        part = Image.fromarray(rgba, 'RGBA')
        scale = FIT / max(part.width, part.height)
        part = part.resize((max(1, round(part.width * scale)), max(1, round(part.height * scale))), Image.LANCZOS)
        canvas = Image.new('RGBA', (SIZE, SIZE), (0, 0, 0, 0))
        canvas.paste(part, ((SIZE - part.width) // 2, (SIZE - part.height) // 2), part)
        canvas.save(os.path.join(OUT, f'{name}.png'), optimize=True)
        print('  ', name, part.size)


if __name__ == '__main__':
    main()
