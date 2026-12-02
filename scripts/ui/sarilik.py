"""Sarılık ölçüsü: bir ekran görüntüsünde sarı/altın pikselin payı (Kerem 2026-12-02: "oyunu sarılıktan arındır").

    python scripts/ui/sarilik.py .shots/yakinlik-once [.shots/yakinlik-sonra]

Sarı = OKLCH tonu 55-112°, doygunluk ≥ 0.055, açıklık ≥ 0.30. `pay` ekranın yüzdesi, `doy` sarı
piksellerin ortanca doygunluğu, `yük` ikisinin çarpımıdır (göze binen sarı). İki klasör verilirse fark yazar.
"""
import glob
import os
import sys
import numpy as np
from PIL import Image



def oklch(rgb):
    c = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    r, g, b = c[..., 0], c[..., 1], c[..., 2]
    l = np.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
    m = np.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
    s = np.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
    L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s
    A = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s
    B = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
    return L, np.hypot(A, B), np.degrees(np.arctan2(B, A)) % 360


def measure(path):
    im = np.asarray(Image.open(path).convert('RGB').resize((768, 432), Image.BOX)).astype(np.float64) / 255
    L, C, h = oklch(im)
    mask = (h > 55) & (h < 112) & (C >= 0.055) & (L >= 0.30)
    pay = mask.mean() * 100
    doy = float(np.median(C[mask])) if mask.any() else 0.0
    return pay, doy, float(C[mask].sum() / mask.size * 1000)


if __name__ == '__main__':
    dirs = sys.argv[1:]
    rows = {}
    for d in dirs:
        for f in sorted(glob.glob(os.path.join(d, '*.png'))):
            n = os.path.basename(f)[:-4]
            if n.endswith('-isaret'):
                continue
            rows.setdefault(n, []).append(measure(f))
    for n, vals in rows.items():
        print(f'{n:22s}', '   '.join(f'pay %{p:5.2f} doy {c:.3f} yük {y:5.2f}' for p, c, y in vals))
    for k in range(len(dirs)):
        ys = [v[k][2] for v in rows.values() if len(v) > k]
        if ys:
            print(f'ortalama yük [{dirs[k]}]: {np.mean(ys):.2f}')
