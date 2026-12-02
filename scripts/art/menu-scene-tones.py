"""Ana menü sahnelerinin ton düzeltmesi ve armanın pirinç tonu: dosyaya pişer (2026-11-29).

Kerem: "menüde hala kodla yapılmış menü efektleri ve arka planlar var istemiyorum". Sahne
resimleri menüde CSS `filter` ile (doygunluk, karşıtlık, parlaklık) ve arma `hue-rotate`
ile boyanıyordu. Aynı hesap burada bir kez yapılır, menü resmi olduğu gibi gösterir.
Kaynaklar yerinde kalır: aynı fotoğraflar ekran fonu, açılış perdesi ve muharebe
penceresinde kendi tonlarıyla kullanılıyor.

    python scripts/art/menu-scene-tones.py

    assets/menu/scene/<tema>.jpg      on sahne (mainMenu.js SCENES)
    assets/menu/eye-mark-brass.webp   menünün arması (index.html #menu-logo)

Hesap CSS Filter Effects tanımıdır (sRGB değerleri üzerinde, her adımdan sonra 0-1'e kırpılır).
Kanıt tarayıcının kendi süzgecidir: MENU_TONE_CHECK=1 ile scripts/ui/menu-fx.plan.mjs kaynağı
eski süzgeçle tuvale çizer ve pişmiş dosyayla piksel farkını yazar.
"""
import math
import os

import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
MENU = os.path.join(ROOT, 'assets', 'menu')

# Eski SCENES `filter` değerleri: (doygunluk, karşıtlık, parlaklık). Kaynak resim -> tema adı.
# Resimlerin ışığı birbirini tutmuyor; on sahne aynı perdede dönerken tek aile gibi dursun.
SCENES = {
    'bombardment': ('main-menu.jpg', 0.88, 1.04, 0.94),
    # Zaten koyu ve çok mavi: kısmak yerine hafif ısıtılır.
    'imperial-hall': ('palace-hall.jpg', 0.78, 1.06, 1.02),
    # Neredeyse tek renk: karşıtlık açılmazsa kurşuni bir levha gibi duruyor.
    'harbour': ('harbour-dawn.jpg', 0.72, 1.14, 0.98),
    'rainy-capital': ('palace-square.jpg', 0.76, 1.08, 1.0),
    'rail-yard': ('rail-yard.jpg', 0.8, 1.1, 0.95),
    'coast-fort': ('coast-fort.jpg', 0.74, 1.1, 0.97),
    # Gece sahnesi: zaten koyu, hafif açılır.
    'crescent-night': ('tulip-night.jpg', 0.9, 1.05, 1.06),
    'valley': ('valley-town.jpg', 0.85, 1.08, 0.96),
    'burning-street': ('burning-street.jpg', 0.86, 1.06, 0.92),
    # En soluk sahne: karşıtlık açılmazsa gri bir yüzey gibi duruyor.
    'field-road': ('field-road.jpg', 0.9, 1.12, 0.92),
}


def saturate(s):
    return np.array([
        [0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s],
        [0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s],
        [0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s],
    ])


def hue_rotate(deg):
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    return np.array([
        [0.213 + 0.787 * c - 0.213 * s, 0.715 - 0.715 * c - 0.715 * s, 0.072 - 0.072 * c + 0.928 * s],
        [0.213 - 0.213 * c + 0.143 * s, 0.715 + 0.285 * c + 0.140 * s, 0.072 - 0.072 * c - 0.283 * s],
        [0.213 - 0.213 * c - 0.787 * s, 0.715 - 0.715 * c + 0.715 * s, 0.072 + 0.928 * c + 0.072 * s],
    ])


def matrix(rgb, m):
    return np.clip(rgb @ m.T, 0, 1)


def contrast(rgb, c):
    return np.clip(rgb * c + (0.5 - 0.5 * c), 0, 1)


def brightness(rgb, b):
    return np.clip(rgb * b, 0, 1)


def tone_scenes():
    out_dir = os.path.join(MENU, 'scene')
    os.makedirs(out_dir, exist_ok=True)
    for theme, (src, sat, con, bri) in SCENES.items():
        img = Image.open(os.path.join(MENU, src)).convert('RGB')
        rgb = np.asarray(img).astype(np.float64) / 255
        rgb = brightness(contrast(matrix(rgb, saturate(sat)), con), bri)
        out = Image.fromarray(np.round(rgb * 255).astype(np.uint8), 'RGB')
        path = os.path.join(out_dir, f'{theme}.jpg')
        out.save(path, quality=91, subsampling=2, optimize=True, progressive=True)
        print('[menu-tones]', os.path.relpath(path, ROOT), out.size, f'{os.path.getsize(path) // 1024} KB')


def brass_mark():
    """Arma mavi mürekkeple çizilmiş; menüde `saturate(0.5) hue-rotate(168deg) brightness(1.08)`
    ile pirince çevriliyordu (boot.css perdesi hâlâ öyle çevirir, kaynak dosya değişmez)."""
    img = Image.open(os.path.join(MENU, 'eye-mark.png')).convert('RGBA')
    arr = np.asarray(img).astype(np.float64) / 255
    rgb = brightness(matrix(matrix(arr[..., :3], saturate(0.5)), hue_rotate(168)), 1.08)
    out = np.dstack([rgb, arr[..., 3]])
    path = os.path.join(MENU, 'eye-mark-brass.webp')
    Image.fromarray(np.round(out * 255).astype(np.uint8), 'RGBA').save(path, quality=92, method=6)
    print('[menu-tones]', os.path.relpath(path, ROOT), img.size, f'{os.path.getsize(path) // 1024} KB')


if __name__ == '__main__':
    tone_scenes()
    brass_mark()
