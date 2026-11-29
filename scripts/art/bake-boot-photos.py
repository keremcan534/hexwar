"""Yükleme ekranı fotoğrafları (ui/boot.js PHOTO), menü fotoğraflarından pişer.

Neden: perde fotoğrafı tarayıcıda CSS filtresiyle soluklaştırılıyor, üstüne yazı için düz
bir örtü boyanıyordu; Kerem kodla yapılmış efekt istemiyor (2026-11-29). Ton bir kez dosyaya
pişer: CSS'in eski zinciri birebir (grayscale 0.35, contrast 1.05, brightness 0.62, sRGB'de)
ve alt kısım karanlık odadaki gibi yakılır, yazı fotoğrafın kendi karanlığında okunur.
Çıktı 16:9'dur ve perde onu alttan hizalar: yanık hep yazının altında kalır.

    python scripts/art/bake-boot-photos.py

Kaynak assets/menu/<ad>.jpg (oyunun başka yerleri de kullanır, dokunulmaz), çıktı
assets/ui/boot/<ad>.jpg.
"""
import os

import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(ROOT, 'assets', 'menu')
OUT = os.path.join(ROOT, 'assets', 'ui', 'boot')
NAMES = ['harbour-dawn', 'coast-fort', 'palace-hall', 'palace-square']

GRAY, CONTRAST, BRIGHT = 0.35, 1.05, 0.62
# Yanık: y0'dan (yüksekliğin payı) y1'e yumuşak iner, altta 1 - BURN çarpanında kalır.
# Yazı bloğu (boot.css .boot-panel) yüksekliğin ~%68-93'ünde durur.
BURN_FROM, BURN_TO, BURN = 0.34, 0.74, 0.6
ASPECT = 16 / 9


def css_tone(rgb):
    """CSS filter: grayscale(GRAY) contrast(CONTRAST) brightness(BRIGHT), 0-1 sRGB."""
    s = 1 - GRAY
    m = np.array([
        [0.2126 + 0.7874 * s, 0.7152 - 0.7152 * s, 0.0722 - 0.0722 * s],
        [0.2126 - 0.2126 * s, 0.7152 + 0.2848 * s, 0.0722 - 0.0722 * s],
        [0.2126 - 0.2126 * s, 0.7152 - 0.7152 * s, 0.0722 + 0.9278 * s],
    ])
    out = np.clip(rgb @ m.T, 0, 1)
    out = np.clip((out - 0.5) * CONTRAST + 0.5, 0, 1)
    return np.clip(out * BRIGHT, 0, 1)


def burn(height):
    y = np.linspace(0, 1, height)
    t = np.clip((y - BURN_FROM) / (BURN_TO - BURN_FROM), 0, 1)
    t = t * t * (3 - 2 * t)
    return (1 - BURN * t)[:, None, None]


def crop_169(im):
    w, h = im.size
    if w / h > ASPECT + 0.01:
        nw = round(h * ASPECT)
        x = (w - nw) // 2
        return im.crop((x, 0, x + nw, h))
    if w / h < ASPECT - 0.01:
        nh = round(w / ASPECT)
        y = (h - nh) // 2
        return im.crop((0, y, w, y + nh))
    return im


def main():
    os.makedirs(OUT, exist_ok=True)
    for name in NAMES:
        im = crop_169(Image.open(os.path.join(SRC, f'{name}.jpg')).convert('RGB'))
        rgb = np.asarray(im, dtype=np.float32) / 255
        rgb = css_tone(rgb) * burn(rgb.shape[0])
        out = Image.fromarray(np.round(rgb * 255).astype(np.uint8))
        path = os.path.join(OUT, f'{name}.jpg')
        out.save(path, quality=88, optimize=True, progressive=True)
        print(f'{path}  {out.size[0]}x{out.size[1]}  {os.path.getsize(path) // 1024} KB')


if __name__ == '__main__':
    main()
