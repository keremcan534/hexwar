"""Resim varlıklarının altın sarısını kısar (Kerem 2026-12-02: "oyunu sarılıktan arındır").

Kaynak her zaman git'teki KAYNAK sürümüdür: betik kaç kere koşarsa koşsun ikinci kez soldurmaz.
Dönüşüm scripts/art/accent-skin.py `recolor_hue` (yalnız pirinç bandı; emaye, alev, kumaş aynı kalır).

    python scripts/art/debrass.py
"""
import importlib.util
import io
import os
import subprocess
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
KAYNAK = 'd53512b'
spec = importlib.util.spec_from_file_location('accent_skin', os.path.join(os.path.dirname(__file__), 'accent-skin.py'))
accent = importlib.util.module_from_spec(spec)
spec.loader.exec_module(accent)

# klasör: (ton, doygunluk çarpanı). Madeni parça (arma, kabza, çerçeve) arayüzün bronzuna iner;
# simge nesneleri (tuğla, dosya, zeytin dalı) kimliğini koruyacak kadar.
DIRS = {
    'assets/ui/crest': (80.0, 0.40),
    'assets/ui/parts': (80.0, 0.40),
    'assets/icons/kpi-real': (80.0, 0.60),
    'assets/icons/tabs-medal': (80.0, 0.62),
    'assets/icons/ui-art': (80.0, 0.42),
    'assets/icons/map-marks': (80.0, 0.45),
    'assets/icons/map-plates': (80.0, 0.45),
    'assets/icons/hud-photo': (80.0, 0.60),
    'assets/programme': (80.0, 0.60),
    'assets/ui/crisis': (80.0, 0.70),
}
# Uyarı kehribarı anlam rengidir.
SKIP = {'assets/ui/parts/fill_amber.webp'}


def main():
    for folder, (hue, mul) in DIRS.items():
        names = subprocess.run(['git', 'ls-tree', '--name-only', f'{KAYNAK}:{folder}'], cwd=ROOT, capture_output=True, text=True).stdout.split('\n')
        n = 0
        for name in names:
            path = f'{folder}/{name}'
            if not name.lower().endswith(('.webp', '.png')) or path in SKIP:
                continue
            data = subprocess.run(['git', 'show', f'{KAYNAK}:{path}'], cwd=ROOT, capture_output=True).stdout
            img = accent.recolor_hue(Image.open(io.BytesIO(data)), hue, mul)
            out = os.path.join(ROOT, path)
            if name.endswith('.png'):
                img.save(out, optimize=True)
            else:
                img.save(out, 'WEBP', quality=93, method=6)
            n += 1
        print(folder, n)


if __name__ == '__main__':
    main()
