# Küçük denetimlerin 3B parçaları (assets/ui/parts3d): AUTO şalteri, meclis koltuğu iğneleri,
# devletin rotası levhası ve iğnesi.
#
#   "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b -P scripts/art/bake_controls.py
#   ... -- --only=salter-acik,rota
#   python scripts/art/bake_controls.py --pack     (PNG → WebP)
#
# Neden (Kerem 2026-12-02): "grafiksel olarak wow dedirtmesi gerekli, paint gibi durmamalı; basit
# bir buton olsa bile". Bunlar düz daire ve siyah haptı. Işık ve malzeme düğme ailesiyle aynıdır
# (bake_buttons.py: üst-sol güneş, soluk bronz halka, camlı emaye); bronz kısıktır (sarılık yok).

import math
import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'ui', 'parts3d')
TMP = os.path.join(ROOT, 'tmp', 'bake-controls')

# src/game/politics.js PARTIES renkleri (sRGB).
PARTY = {'conservative': '#4a6fa5', 'liberal': '#d9a73b', 'nationalist': '#8b3a3a', 'socialist': '#c0392b'}
# Karedeki köşeler: nationGovernment courseView.corners (x: elit→halk, y: düzen→reform).
CORNER = {'conservative': (-1, 1), 'nationalist': (1, 1), 'liberal': (-1, -1), 'socialist': (1, -1)}

# ad: (genişlik, yükseklik) çıktı pikseli
SIZE = {'salter-acik': (132, 72), 'salter-kapali': (132, 72), 'rota': (432, 432), 'rota-igne': (72, 72)}
for _p in PARTY:
    SIZE[f'koltuk-{_p}'] = (72, 72)
    SIZE[f'koltuk-{_p}-on'] = (72, 72)
SS = 3


def lin(hexa):
    c = [int(hexa[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def bake():
    import bpy
    from mathutils import Vector

    only = None
    for a in (sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []):
        if a.startswith('--only='):
            only = set(a.split('=', 1)[1].split(','))

    def mat(name, base, metal, rough, coat=0.0, glow=0.0, aged=0.0, grain=0.0, size=1.0):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        b = nt.nodes['Principled BSDF']
        b.inputs['Metallic'].default_value = metal
        b.inputs['Roughness'].default_value = rough
        b.inputs['Base Color'].default_value = (*base, 1)
        if coat:
            b.inputs['Coat Weight'].default_value = coat
            b.inputs['Coat Roughness'].default_value = 0.08
        if glow:
            b.inputs['Emission Color'].default_value = (*base, 1)
            b.inputs['Emission Strength'].default_value = glow
        coord = nt.nodes.new('ShaderNodeTexCoord')
        noise = nt.nodes.new('ShaderNodeTexNoise')
        noise.inputs['Scale'].default_value = 0.11 / size
        noise.inputs['Detail'].default_value = 9.0
        noise.inputs['Roughness'].default_value = 0.62
        nt.links.new(coord.outputs['Object'], noise.inputs['Vector'])
        if aged or grain:
            mix = nt.nodes.new('ShaderNodeMix')
            mix.data_type = 'RGBA'
            lo = 1.0 - max(aged, grain)
            mix.inputs['A'].default_value = (base[0] * lo, base[1] * lo, base[2] * lo, 1)
            mix.inputs['B'].default_value = (*base, 1)
            ramp = nt.nodes.new('ShaderNodeMapRange')
            ramp.inputs['From Min'].default_value = 0.36
            ramp.inputs['From Max'].default_value = 0.64
            nt.links.new(noise.outputs['Fac'], ramp.inputs['Value'])
            nt.links.new(ramp.outputs['Result'], mix.inputs['Factor'])
            nt.links.new(mix.outputs['Result'], b.inputs['Base Color'])
        bump = nt.nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value = 0.14 if metal else 0.05
        bump.inputs['Distance'].default_value = 0.6
        nt.links.new(noise.outputs['Fac'], bump.inputs['Height'])
        nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
        return m

    def stadium(w, h, r, z, seg=20):
        pts = []
        for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
            for i in range(seg + 1):
                a = math.radians(a0 + 90 * i / seg)
                pt = (cx + r * math.cos(a), cy + r * math.sin(a), z)
                # Dairede dört yayın uçları üst üste gelir; çift nokta yüzeyde artı biçimli dikiş bırakıyordu.
                if not pts or math.dist(pt, pts[-1]) > 1e-4:
                    pts.append(pt)
        if math.dist(pts[0], pts[-1]) < 1e-4:
            pts.pop()
        return pts

    def solid(name, w, h, r, rings, m, at=(0, 0), cap=True):
        """İç içe halkalar: (içeri pay, yükseklik)."""
        verts, faces, n = [], [], None
        for inset, z in rings:
            ring = stadium(w - 2 * inset, h - 2 * inset, max(0.5, r - inset), z)
            n = len(ring)
            verts += [(x + at[0], y + at[1], zz) for x, y, zz in ring]
        for k in range(len(rings) - 1):
            for i in range(n):
                j = (i + 1) % n
                faces.append((k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i))
        if cap:
            faces.append(tuple((len(rings) - 1) * n + i for i in range(n)))
        me = bpy.data.meshes.new(name)
        me.from_pydata(verts, [], faces)
        me.update()
        for p in me.polygons:
            p.use_smooth = True
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        me.materials.append(m)
        return ob

    def tube(w0, high, base=0.0, n=14):
        """Yarım yuvarlak halka profili."""
        return [(w0 * i / n, base + high * math.sin(math.pi * i / n)) for i in range(n + 1)]

    def dome(inset, high, base, n=16):
        return [(inset[0] + (inset[1] - inset[0]) * i / n, base + high * math.sin(math.pi / 2 * i / n)) for i in range(n + 1)]

    def aim(ob, target):
        ob.rotation_euler = (Vector(target) - ob.location).to_track_quat('-Z', 'Y').to_euler()

    BRONZE = (0.46, 0.375, 0.27)
    DARK = (0.0045, 0.0048, 0.0055)

    def switch(on):
        W, H = 132, 72
        w, h = 124, 62
        solid('halka', w, h, h / 2, [(0, -4)] + tube(8.5, 6.5) + [(8.5, -7)], mat('bronz', BRONZE, 1.0, 0.30, aged=0.55), cap=False)
        bed = mat('yatak', (0.010, 0.085, 0.030) if on else (0.012, 0.013, 0.015), 0.0, 0.34, coat=0.8, glow=0.9 if on else 0.0, grain=0.35)
        solid('yatak', w - 15, h - 15, (h - 15) / 2, [(0, -7), (4, -9)], bed)
        x = (w - h) / 2 * (1 if on else -1)
        d = 46
        # Topuz: fildişi değil fırçalı çelik; ortası çukur, kenarı bombeli (parmak yeri).
        steel = mat('topuz', (0.58, 0.57, 0.55), 1.0, 0.27, aged=0.3)
        solid('etek', d + 4, d + 4, (d + 4) / 2, [(0, -6), (0, 2)], mat('etek', DARK, 0.0, 0.6), at=(x, 0))
        solid('topuz', d, d, d / 2, [(0, -4), (0, 5)] + [(0.0 + 6 * i / 8, 5 + 6 * math.sin(math.pi / 2 * i / 8)) for i in range(9)] + [(9, 9.5), (13, 7.6), (22, 6.8)], steel, at=(x, 0))
        return W, H

    def seat(color, on):
        base = lin(color)
        k = 1.25 if on else 0.82
        rim = (0.80, 0.74, 0.62) if on else (0.30, 0.255, 0.195)
        solid('halka', 66, 66, 33, [(0, -3)] + tube(9, 6.0) + [(9, -3)], mat('bronz', rim, 1.0, 0.24 if on else 0.36, aged=0.45), cap=False)
        solid('emaye', 52, 52, 26, dome((0, 25.4), 12, -3), mat('emaye', tuple(min(1, c * k) for c in base), 0.0, 0.16, coat=1.0, grain=0.16))
        return 72, 72

    def course():
        S = 432
        solid('cerceve', S - 6, S - 6, 12, [(0, -6)] + tube(20, 11) + [(20, -8)], mat('bronz', BRONZE, 1.0, 0.31, aged=0.55), cap=False)
        half = (S - 6 - 40) / 2
        cell = half - 4
        for pid, (cx, cy) in CORNER.items():
            c = lin(PARTY[pid])
            deep = tuple(x * 0.15 + 0.002 for x in c)
            solid(pid, cell, cell, 4, dome((0, 16), 4.5, -8) + [(cell / 2 - 1, -3.2)], mat(pid, deep, 0.0, 0.30, coat=0.7, grain=0.16, size=0.5), at=(cx * (half / 2 + 0.5), cy * (half / 2 + 0.5)))
        wire = mat('tel', (0.42, 0.36, 0.28), 1.0, 0.34, aged=0.4)
        for horizontal in (True, False):
            w, h = (S - 44, 5) if horizontal else (5, S - 44)
            solid('tel', w, h, 2.4, [(0, -8), (0, -2), (1.2, -0.6)], wire)
        # İnce ayar telleri: eksenin yarısında kazınmış çizgi.
        faint = mat('cizgi', (0.16, 0.15, 0.14), 1.0, 0.5, aged=0.4)
        for f in (-0.5, 0.5):
            for horizontal in (True, False):
                w, h = (S - 60, 1.6) if horizontal else (1.6, S - 60)
                solid('cizgi', w, h, 0.7, [(0, -6), (0, -3.0)], faint, at=(0, f * half) if horizontal else (f * half, 0))
        return S, S

    def pin():
        solid('halka', 52, 52, 26, [(0, -3)] + tube(7, 6) + [(7, -3)], mat('bronz', (0.62, 0.55, 0.44), 1.0, 0.26, aged=0.4), cap=False)
        solid('fildisi', 42, 42, 21, dome((0, 20.4), 15, -2), mat('fildisi', (0.80, 0.755, 0.66), 0.0, 0.20, coat=1.0, grain=0.12))
        return 72, 72

    for name, (w, h) in SIZE.items():
        if only and name not in only:
            continue
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.preferences.addon_enable(module='cycles')
        sc = bpy.context.scene
        r = sc.render
        r.engine = 'CYCLES'
        r.film_transparent = True
        r.image_settings.file_format = 'PNG'
        r.image_settings.color_mode = 'RGBA'
        r.resolution_x, r.resolution_y, r.resolution_percentage = w * SS, h * SS, 100
        sc.view_settings.view_transform = 'Standard'
        sc.cycles.device = 'CPU'
        sc.cycles.samples = 160
        sc.cycles.use_denoising = True
        world = bpy.data.worlds.new('ortam')
        world.use_nodes = True
        bg = world.node_tree.nodes['Background']
        bg.inputs[0].default_value = (0.30, 0.33, 0.37, 1)
        bg.inputs[1].default_value = 0.42
        sc.world = world
        if name.startswith('salter'):
            switch(name.endswith('acik'))
        elif name.startswith('koltuk'):
            seat(PARTY[name.split('-')[1]], name.endswith('-on'))
        elif name == 'rota':
            course()
        else:
            pin()
        for energy, angle, loc in ((3.4, 18, (-0.7, 1.2, 1.4)), (0.5, 60, (0.8, -1.0, 1.2))):
            light = bpy.data.lights.new('isik', 'SUN')
            light.energy, light.angle = energy, math.radians(angle)
            ob = bpy.data.objects.new('isik', light)
            ob.location = loc
            sc.collection.objects.link(ob)
            aim(ob, (0, 0, 0))
        cam = bpy.data.cameras.new('kamera')
        cam.type, cam.ortho_scale, cam.clip_end = 'ORTHO', max(w, h), 2000
        cob = bpy.data.objects.new('kamera', cam)
        cob.location = (0, 0, 600)
        sc.collection.objects.link(cob)
        sc.camera = cob
        os.makedirs(TMP, exist_ok=True)
        r.filepath = os.path.join(TMP, name + '.png')
        bpy.ops.render.render(write_still=True)
        print('[controls]', name, flush=True)


def pack():
    from PIL import Image
    os.makedirs(OUT, exist_ok=True)
    for name, size in SIZE.items():
        src = os.path.join(TMP, name + '.png')
        if not os.path.exists(src):
            continue
        Image.open(src).convert('RGBA').resize(size, Image.LANCZOS).save(os.path.join(OUT, name + '.webp'), 'WEBP', quality=94, method=6)
        print('ok', name)


if '--pack' in sys.argv:
    pack()
else:
    bake()
