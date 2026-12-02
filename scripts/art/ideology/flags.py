"""Ana menünün ideoloji seçicisi: dört bayrak, Blender bez simülasyonu (2026-11-29).

Kerem: "sağ üstte seçilebilir bayrak 4 ideolojiyi temsil eden iyi dizayn edilmiş". Bayraklar
onaylı tasarım sayfasındandır (assets/incoming/ideoloji/bayrak-*.webp); ince koyu bir gönderde
pirinç mızrak başı, bez rüzgârda dalgalanır. Her ideoloji için üç çıktı (saydam zemin):

  flag-<id>.webm      seçili hâl: dalgalanan kısa döngü (VP9 + alfa)
  flag-<id>.webp      üstüne gelince: aynı bezin ışıklı durgun karesi
  flag-<id>-dim.webp  seçili değil: aynı kare, ışık kısık (gölgede); CSS süzgeci değil, render

    blender -b -P scripts/art/ideology/flags.py -- [--out .shots/ideology/flags] [--samples 64]
    bash: ardından encode (bu betik sonunda ffmpeg'i kendisi çağırır)
"""
import math
import os
import subprocess
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit  # noqa: E402

OPT = kit.args({'out': os.path.join(kit.ROOT, '.shots', 'ideology', 'flags'), 'samples': 64, 'res': (320, 256)})
LOOP = 72          # 3 sn
TEX = os.path.join(kit.ROOT, 'assets', 'incoming', 'ideoloji')
ASSETS = os.path.join(kit.ROOT, 'assets', 'menu', 'ideology')
IDS = [('conservative', 'muhafazakar'), ('liberal', 'liberal'), ('nationalist', 'milliyetci'), ('socialist', 'sosyalist')]

FLAG = {'kind': 'fly', 'cols': 36, 'rows': 24, 'w': 3.0, 'h': 2.0, 'settle': 160, 'capture': 420,
        'seed': 5, 'quality': 10, 'mass': 0.05, 'tension': 18.0, 'compression': 5.0, 'shear': 6.0,
        'bending': 0.5, 'air': 1.0, 'gravity': 0.5, 'wind': 190.0, 'gust': 0.25, 'yaw': 4.0, 'swing': 10.0,
        'turb': 320.0, 'turb_size': 0.85, 'turb_speed': 2.6}


def build(loop):
    sc = bpy.context.scene
    sc.render.film_transparent = True
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.image_settings.color_depth = '8'
    world = sc.world
    bg = world.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (0.03, 0.035, 0.045, 1)
    bg.inputs['Strength'].default_value = 1.0
    staff_mat = kit.wood('gönder', tint=(0.07, 0.035, 0.018), scale=12.0, rough=0.35, coat=0.4)
    brass = kit.brass('pirinç')
    # Gönder: bezin sol kenarı x = 0; bez z ∈ [-1, 1].
    kit.cylinder('gönder', 0.045, 3.1, (-0.04, 0.0, -0.45), staff_mat, verts=24)
    kit.lathe('mızrak', [(0.0, 0), (0.07, 0), (0.08, 0.05), (0.05, 0.1), (0.06, 0.14), (0.11, 0.28), (0.07, 0.5),
                         (0.0, 0.72)], (-0.04, 0.0, 1.1), brass, steps=24).scale = (1.0, 0.45, 1.0)
    kit.lathe('bilezik', [(0.0, 0), (0.065, 0), (0.07, 0.04), (0.065, 0.08), (0.0, 0.08)], (-0.04, 0.0, 1.02), brass, steps=24)
    kit.lathe('dip', [(0.0, 0), (0.06, 0), (0.07, 0.06), (0.05, 0.12), (0.0, 0.12)], (-0.04, 0.0, -2.0), brass, steps=24)
    cloth = kit.Cloth('bayrak', loop, FLAG, None, (0.0, 0.0, 0.0), subsurf=2, thickness=0.006)
    # Işık: üst sol önden sıcak anahtar, arkadan sağ kenar ışığı, zayıf soğuk dolgu.
    key = kit.light('anahtar', 'AREA', (-1.2, -4.5, 2.6), 260.0, color=(1.0, 0.92, 0.82), size=2.5)
    kit.aim(key, (1.4, 0.0, 0.0))
    rim = kit.light('kenar', 'AREA', (4.5, 3.0, 1.5), 180.0, color=(0.85, 0.9, 1.0), size=2.0)
    kit.aim(rim, (1.5, 0.0, 0.0))
    fill = kit.light('dolgu', 'AREA', (2.0, -5.0, -2.0), 40.0, color=(0.7, 0.78, 1.0), size=4.0)
    kit.aim(fill, (1.5, 0.0, 0.0))
    cam = kit.camera(lens=70, clip=(0.1, 100))
    cam.location = (1.5, -9.6, 0.05)
    kit.aim(cam, (1.42, 0.0, -0.12))
    return sc, cloth, (key, rim, fill)


def render_one(sc, cloth, lights, ident, tr, offset):
    out = os.path.join(OPT['out'], ident)
    os.makedirs(out, exist_ok=True)
    mat = kit.flag_material(f'bayrak-{ident}', os.path.join(TEX, f'bayrak-{tr}.webp'), translucency=0.22, sheen=0.55)
    cloth.obj.data.materials.clear()
    cloth.obj.data.materials.append(mat)
    cloth.offset = offset
    key, rim, fill = lights
    base = (key.data.energy, rim.data.energy, fill.data.energy)
    for f in range(LOOP):
        path = os.path.join(out, f'f_{f:04d}.png')
        if os.path.exists(path) and not OPT['force']:
            continue
        cloth.at(f)
        sc.render.filepath = path
        bpy.ops.render.render(write_still=True)
    # Sönük kare: aynı poz, anahtar ve kenar ışığı kısık (seçili değil, gölgede).
    cloth.at(0)
    key.data.energy, rim.data.energy, fill.data.energy = base[0] * 0.28, base[1] * 0.35, base[2] * 0.6
    sc.render.filepath = os.path.join(out, 'dim.png')
    bpy.ops.render.render(write_still=True)
    key.data.energy, rim.data.energy, fill.data.energy = base
    return out


def encode(ident, src):
    os.makedirs(ASSETS, exist_ok=True)
    webm = os.path.join(ASSETS, f'flag-{ident}.webm')
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-framerate', str(kit.FPS), '-i', os.path.join(src, 'f_%04d.png'),
                    '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', '30', '-auto-alt-ref', '0',
                    '-row-mt', '1', '-an', webm], check=True)
    for name, frame in ((f'flag-{ident}.webp', 'f_0000.png'), (f'flag-{ident}-dim.webp', 'dim.png')):
        subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', os.path.join(src, frame), '-c:v', 'libwebp',
                        '-quality', '90', '-lossless', '0', '-compression_level', '6', os.path.join(ASSETS, name)], check=True)
    kit.log(ident, os.path.getsize(webm) // 1024, 'KB')


def main():
    sc = kit.setup(OPT, exposure=0.0, bounces=(6, 3, 3, 4, 0))
    sc.cycles.use_denoising = True
    raw = kit.simulate_cloth(FLAG)
    loop = kit.make_loop(raw, LOOP, fade=18, step=1)
    sc, cloth, lights = build(loop)
    for i, (ident, tr) in enumerate(IDS):
        src = render_one(sc, cloth, lights, ident, tr, offset=i * 17)
        encode(ident, src)


main()
