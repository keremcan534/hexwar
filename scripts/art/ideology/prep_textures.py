"""İdeoloji sancak ve bayrak dokuları: Codex sayfalarından Blender dokusuna (2026-11-29).

Sancaklar (dikey, macenta zemin) zeminden ayrıştırılır: alfa zemine uzaklıktan gelir
(slice-sheets.py unmix_magenta ile aynı yol), saçak iplikleri arası saydam kalır. Codex
sancağın üstüne ince bir çubuk çizmiş: çubuk bezden geniş olduğu için o satırlar kesilir,
bezin üst kenarı Blender'daki çubuğa iğnelenir.

Bayraklar (onaylı tasarım sayfasının dört kesiti) olduğu gibi alınır.

    python scripts/art/ideology/prep_textures.py <codex-koşu-klasörü> <bayrak-kesit-klasörü>
"""
import os
import sys
import tempfile

import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'incoming', 'ideoloji')
NAMES = {'conservative': 'muhafazakar', 'liberal': 'liberal', 'nationalist': 'milliyetci', 'socialist': 'sosyalist'}


def unmix_magenta(rgb):
    c = rgb.astype(np.float32)
    k = np.array([255.0, 0.0, 255.0], dtype=np.float32)
    d = np.sqrt(((c - k) ** 2).sum(axis=2))
    a = np.clip((d - 55.0) / 110.0, 0.0, 1.0)
    safe = np.maximum(a, 1e-3)[..., None]
    f = np.where(a[..., None] < 1.0, np.clip((c - (1.0 - safe) * k) / safe, 0, 255), c)
    spill = np.clip(np.minimum(f[..., 0], f[..., 2]) - f[..., 1] - 40.0, 0, None) * (a < 1.0)
    f[..., 0] -= spill
    f[..., 2] -= spill
    return np.clip(f, 0, 255), a


def banner(src, dst):
    rgb = np.asarray(Image.open(src).convert('RGB'))
    f, a = unmix_magenta(rgb)
    # Saçak iplikleri arasındaki dar boşluklar yarı karışık pikseldir; uzaklık eşiği onları
    # tam saydam yapmıyor ve bezde pembe çizgi kalıyordu. Macenta tonlu (kırmızı ve mavi
    # birlikte yeşilin üstünde) pikselin alfası kısılır; alan renklerinin hiçbiri böyle değil.
    c = rgb.astype(np.float32)
    magenta = np.clip((np.minimum(c[..., 0], c[..., 2]) - c[..., 1] - 25.0) / 50.0, 0, 1)
    a = a * (1 - magenta)
    solid = a > 0.5
    rows = np.where(solid.mean(1) > 0.02)[0]
    cols = np.where(solid.mean(0) > 0.02)[0]
    y0, y1 = rows.min(), rows.max()
    # Bezin eni: yüksekliğin ortasındaki satırın dolu aralığı.
    mid = solid[(y0 + y1) // 2]
    xs = np.where(mid)[0]
    bx0, bx1 = xs.min(), xs.max()
    # Üstteki çubuk: bezden geniş satırlar (iki yana 3 px'ten fazla taşan).
    top = y0
    for y in range(y0, y0 + 80):
        r = np.where(solid[y])[0]
        if len(r) and (r.min() < bx0 - 3 or r.max() > bx1 + 3):
            top = y + 1
    # Çubuğun altındaki gölgeli birkaç satırı da at: bez temiz bir kenarla başlasın.
    top += 4
    # Saydam piksellerin rengi en yakın dolu pikselden gelir: Blender dokuyu kübik süzerken
    # kenar, ayrıştırmanın saydam yerde bıraktığı anlamsız renge karışıp hale yapmasın.
    from scipy import ndimage
    idx = ndimage.distance_transform_edt(a < 0.5, return_distances=False, return_indices=True)
    f = np.where((a < 0.5)[..., None], f[idx[0], idx[1]], f)
    crop = np.dstack([f, a * 255])[top:y1 + 1, bx0:bx1 + 1].astype(np.uint8)
    im = Image.fromarray(crop, 'RGBA')
    im.save(dst, optimize=True)
    print(os.path.basename(dst), im.size, 'oran', round(im.size[1] / im.size[0], 3))
    return im


# Sahnedeki sancaklar konseptte uzun (boy/en ~2.4-2.8); Codex sayfası ~1.5-1.9 veriyor.
# Bütün resmi germek madalyonu elipse çevirir: yalnız madalyon ile saçak arasındaki düz
# ipek bandı uzatılır. Bant elle verilmez, ölçülür: orta şeritte (kenar süsü hariç) yalnız
# zemin renginden oluşan en uzun satır dizisi.
LONG = {'muhafazakar': 2.7, 'liberal': 2.3, 'milliyetci': 2.1, 'sosyalist': 2.5}


def plain_band(im):
    a = np.asarray(im.convert('RGBA')).astype(np.float32)
    h, w = a.shape[:2]
    x0, x1 = int(w * 0.14), int(w * 0.86)
    mid = a[:, x0:x1, :3]
    field = np.median(a[int(h * 0.55):int(h * 0.8), x0:x1, :3].reshape(-1, 3), axis=0)
    # Dokuma ve ışık dalgası düz ipekte satırın %2-6'sını eşiğin üstüne taşıyor; madalyon
    # ve saçak satırları %10'un üstünde. Tek satırlık sıçrama bandı bölmesin diye yumuşatılır.
    off = np.sqrt(((mid - field) ** 2).sum(-1)) > 75
    frac = off.mean(1)
    frac = np.convolve(frac, np.ones(9) / 9, mode='same')
    busy = frac > 0.07
    best, run, start = (0, 0), 0, 0
    for y in range(h):
        if not busy[y]:
            if run == 0:
                start = y
            run += 1
            if run > best[1] - best[0]:
                best = (start, start + run)
        else:
            run = 0
    pad = int(h * 0.025)
    return best[0] + pad, best[1] - pad


def lengthen(src, dst, aspect):
    im = Image.open(src)
    w, h = im.size
    b0, b1 = plain_band(im)
    print('  düz bant', b0, b1, f'({b0 / h:.2f}-{b1 / h:.2f})')
    target = round(w * aspect)
    grow = target - h
    if grow <= 0:
        im.save(dst, quality=95, method=6, exact=True)
        return im
    mid = im.crop((0, b0, w, b1)).resize((w, (b1 - b0) + grow), Image.LANCZOS)
    out = Image.new('RGBA', (w, target))
    out.paste(im.crop((0, 0, w, b0)), (0, 0))
    out.paste(mid, (0, b0))
    out.paste(im.crop((0, b1, w, h)), (0, b0 + mid.height))
    out.save(dst, quality=95, method=6, exact=True)
    print(os.path.basename(dst), out.size, 'oran', round(out.size[1] / out.size[0], 3))
    return out


def main():
    runs, flags = sys.argv[1], sys.argv[2]
    os.makedirs(OUT, exist_ok=True)
    for party, tr in NAMES.items():
        # Kısa sancak ara üründür: depoya girmez, uzunu ondan türer.
        short = os.path.join(tempfile.gettempdir(), f'sancak-{tr}.png')
        banner(os.path.join(runs, f'banner-{party}', 'concept.png'), short)
        lengthen(short, os.path.join(OUT, f'sancak-{tr}-uzun.webp'), LONG[tr])
        im = Image.open(os.path.join(flags, f'{party}.png')).convert('RGB')
        im.save(os.path.join(OUT, f'bayrak-{tr}.webp'), quality=95, method=6)
        print(f'bayrak-{tr}.webp', im.size)


if __name__ == '__main__':
    main()
