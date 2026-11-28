"""Dünya krizleri küresi (TASARIM §19, 2026-11-28, Codex gpt-6.2-sol).

Kaynak: assets/incoming/arayuz/kriz-kure.webp — macenta zeminde tek satır, dört uzun sütun:
sakin, için için yanan, yanan, alevler içinde. Dört kademe AYNI kutuyla kesilir (sütunların
ortak sınırlayıcı kutusu): küre her resimde aynı yerde ve aynı boyda durur, yalnız ateş ve duman
büyür. Kesik yok: kutu dumanın en yükseğini de içine alır (Kerem: "dünya ikonunda kesik var").

    python scripts/art/crisis-globe.py
"""
import importlib.util
import os
import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
spec = importlib.util.spec_from_file_location('slicer', os.path.join(os.path.dirname(__file__), 'slice-sheets.py'))
slicer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(slicer)

SRC = os.path.join(ROOT, 'assets', 'incoming', 'arayuz', 'kriz-kure.webp')
OUT = os.path.join(ROOT, 'assets', 'ui', 'crisis')
NAMES = ['globe-0', 'globe-1', 'globe-2', 'globe-3']
WIDTH = 192


def unmix_smoke(rgb):
    """Duman yarı saydamdır ve macenta zemin ona mor sızar (uzaklık alfası dumanı opak sayıp
    moru içeride bırakıyordu). Duman nötr gridir: c = a·v + (1−a)·K ise kırmızı ve mavinin
    yeşilden fazlası zeminin payıdır, a = 1 − min(R−G, B−G)/255. Alev ve pirinçte B < G olduğu
    için bu terim 1 verir; orada kenarı yine uzaklık alfası (slicer.unmix_magenta) çözer."""
    c = rgb.astype(np.float32)
    k = np.array([255.0, 0.0, 255.0], dtype=np.float32)
    _, a_dist = slicer.unmix_magenta(rgb)
    excess = np.minimum(c[..., 0] - c[..., 1], c[..., 2] - c[..., 1])
    a_grey = np.clip(1.0 - excess / 255.0, 0.0, 1.0)
    a = np.minimum(a_dist, a_grey)
    safe = np.maximum(a, 1e-3)[..., None]
    f = np.clip((c - (1.0 - safe) * k) / safe, 0, 255)
    # Dumanın kendisi (gri alfa uzaklık alfasından küçük): rengi nötr gri, v = G / a.
    # Kanal kanal düzeltme ince tüylerde yeşil saçak bırakıyordu.
    # Dumanın ince kenarında uzaklık alfası küçüktür ve zeminin gürültüsünü büyütür (yeşil
    # saçak): mavisi yeşilinden büyük her yarı saydam piksel de dumandır.
    smoke = (a_grey < a_dist - 1e-3) | ((a < 1.0) & (c[..., 2] >= c[..., 1]))
    v = np.clip(c[..., 1] / np.maximum(safe[..., 0], 0.25), 0, 255)
    for ch in range(3):
        f[..., ch] = np.where(smoke, v, f[..., ch])
    # Kalan mor iz: kırmızı ve mavi birlikte yeşilin üstündeyse ikisini yeşile doğru kıs.
    spill = np.clip(np.minimum(f[..., 0], f[..., 2]) - f[..., 1], 0, None) * (a < 1.0)
    f[..., 0] -= spill
    f[..., 2] -= spill
    return np.clip(f, 0, 255), a


rgb = np.asarray(Image.open(SRC).convert('RGB'))
f, a = unmix_smoke(rgb)
h, w = a.shape
cols = len(NAMES)
boxes = []
for i in range(cols):
    x0, x1 = i * w // cols, (i + 1) * w // cols
    ys, xs = np.nonzero(a[:, x0:x1] > 0.04)
    boxes.append((ys.min(), ys.max() + 1, xs.min(), xs.max() + 1))
pad = 4
top = max(0, min(b[0] for b in boxes) - pad)
bottom = min(h, max(b[1] for b in boxes) + pad)
left = max(0, min(b[2] for b in boxes) - pad)
right = min(w // cols, max(b[3] for b in boxes) + pad)
os.makedirs(OUT, exist_ok=True)
for i, name in enumerate(NAMES):
    x0 = i * w // cols
    rgba = np.dstack([f[top:bottom, x0 + left:x0 + right], a[top:bottom, x0 + left:x0 + right] * 255]).astype(np.uint8)
    part = Image.fromarray(rgba, 'RGBA')
    part = part.resize((WIDTH, round(part.height * WIDTH / part.width)), Image.LANCZOS)
    part.save(os.path.join(OUT, f'{name}.webp'), quality=92, method=6)
    print('  ', name, part.size)
# Kürenin kutudaki yeri (CSS: duman yukarı taşar, küre düğmeye oturur).
globe = boxes[0]
print('küre kutusu (oran): üst %.3f alt %.3f sol %.3f sağ %.3f' % (
    (globe[0] - top) / (bottom - top), (globe[1] - top) / (bottom - top),
    (globe[2] - left) / (right - left), (globe[3] - left) / (right - left)))
