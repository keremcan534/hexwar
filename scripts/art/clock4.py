"""Kanatlı küre saatinin parçaları (2026-12-02, Kerem konsept C; Codex gpt-6.2-sol, URETIM-LISTESI §32).

Kaynak: assets/incoming/arayuz/saat4-{levha,kure,tus}.webp (düz macenta zemin, ışıksız kenar).
Çıktı: assets/ui/clock4/*.webp, CSS ölçüsünün 3 katı. Pirinç, arayüzün bronzuna kısılır; emaye
yüzler (kehribar lamba, kırmızı durak, küre) dokunulmaz, yalnız halkaları kısılır.

    python scripts/art/clock4.py
"""
import importlib.util
import os
import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
INC = os.path.join(ROOT, 'assets', 'incoming', 'arayuz')
OUT = os.path.join(ROOT, 'assets', 'ui', 'clock4')
spec = importlib.util.spec_from_file_location('accent_skin', os.path.join(os.path.dirname(__file__), 'accent-skin.py'))
accent = importlib.util.module_from_spec(spec)
spec.loader.exec_module(accent)


def keyed(path):
    """Macentayı saydama çevirir; kenar pikselindeki macenta sızıntısı ayrıştırılır."""
    a = np.asarray(Image.open(path).convert('RGB')).astype(np.float64) / 255
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    m = np.clip(np.minimum(r, b) - g, 0, 1)          # macenta payı
    alpha = 1 - np.clip((m - 0.12) / 0.62, 0, 1)
    al = np.maximum(alpha, 1e-3)[..., None]
    rgb = np.clip((a - (1 - al) * np.array([1.0, 0.0, 1.0])) / al, 0, 1)
    # Kalan sızıntı: kırmızı ve mavi yeşilden birlikte yüksekse geri çekilir (oksitli kırmızıya dokunmaz).
    spill = np.clip(np.minimum(rgb[..., 0], rgb[..., 2]) - rgb[..., 1], 0, 1)
    edge = (alpha < 0.995)
    rgb[..., 0] = np.where(edge, rgb[..., 0] - spill, rgb[..., 0])
    rgb[..., 2] = np.where(edge, rgb[..., 2] - spill, rgb[..., 2])
    return np.dstack([rgb, alpha])


def boxes(alpha, axis_gap=6):
    """Boş satır/sütunlarla ayrılmış parçaların kutuları (okuma sırası)."""
    solid = alpha > 0.5
    out = []
    rows = np.flatnonzero(solid.any(axis=1))
    bands = np.split(rows, np.flatnonzero(np.diff(rows) > axis_gap) + 1)
    for band in bands:
        y0, y1 = band[0], band[-1] + 1
        if y1 - y0 < 40:
            continue
        cols = np.flatnonzero(solid[y0:y1].any(axis=0))
        runs = np.split(cols, np.flatnonzero(np.diff(cols) > axis_gap) + 1)
        for run in runs:
            if run[-1] - run[0] > 40:
                out.append((run[0], y0, run[-1] + 1, y1))
    return out


def grid(alpha, cols, rows, box):
    x0, y0, x1, y1 = box
    return [(x0 + (x1 - x0) * c / cols, y0 + (y1 - y0) * r / rows, x0 + (x1 - x0) * (c + 1) / cols, y0 + (y1 - y0) * (r + 1) / rows) for r in range(rows) for c in range(cols)]


def crop(arr, box, size):
    img = Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA')
    return img.crop(tuple(int(round(v)) for v in box)).resize(size, Image.LANCZOS)


def tight(arr, box):
    x0, y0, x1, y1 = [int(round(v)) for v in box]
    a = arr[y0:y1, x0:x1, 3] > 0.5
    ys, xs = np.flatnonzero(a.any(axis=1)), np.flatnonzero(a.any(axis=0))
    return (x0 + xs[0], y0 + ys[0], x0 + xs[-1] + 1, y0 + ys[-1] + 1)


def ring_only(img, inner, hue, mul):
    """Yalnız dış halka bronza döner: iç yüz (emaye, küre) aynı kalır."""
    w, h = img.size
    yy, xx = np.mgrid[0:h, 0:w]
    rr = np.hypot((xx + 0.5) / w - 0.5, (yy + 0.5) / h - 0.5) * 2
    k = np.clip((rr - inner) / 0.03, 0, 1)[..., None]
    a = np.asarray(img).astype(np.float64)
    b = np.asarray(accent.recolor_hue(img, hue, mul)).astype(np.float64)
    return Image.fromarray((a * (1 - k) + b * k + 0.5).astype(np.uint8), 'RGBA')


def save(img, name):
    img.save(os.path.join(OUT, name + '.webp'), 'WEBP', quality=94, method=6)
    print(name, img.size)


def main():
    os.makedirs(OUT, exist_ok=True)
    lv = keyed(os.path.join(INC, 'saat4-levha.webp'))
    plate, card = boxes(lv[..., 3])[:2]
    save(accent.recolor_hue(crop(lv, plate, (1344, 168)), 80, 0.42), 'plate')
    save(accent.recolor_hue(crop(lv, card, (552, 132)), 80, 0.50), 'card')
    ku = keyed(os.path.join(INC, 'saat4-kure.webp'))
    for i, b in enumerate(boxes(ku[..., 3])[:4]):
        save(ring_only(crop(ku, b, (216, 216)), 0.80, 80, 0.42), f'globe-{i}')
    tu = keyed(os.path.join(INC, 'saat4-tus.webp'))
    al = tu[..., 3] > 0.5
    ys, xs = np.flatnonzero(al.any(axis=1)), np.flatnonzero(al.any(axis=0))
    cells = grid(tu[..., 3], 7, 2, (xs[0], ys[0], xs[-1] + 1, ys[-1] + 1))
    names = ['pause', 'play', 'k1', 'k2', 'k3', 'k4', 'k5', 'pause-lit', 'play-lit', 'k1-lit', 'k2-lit', 'k3-lit', 'k4-lit', 'k5-lit']
    for name, c in zip(names, cells):
        save(ring_only(crop(tu, tight(tu, c), (96, 96)), 0.80, 80, 0.42), name)


if __name__ == '__main__':
    main()
