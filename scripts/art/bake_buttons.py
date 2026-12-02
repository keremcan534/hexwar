# Arayüzün düğme ailesi: gerçek 3B tuş, altı hâl, tek geometri (assets/ui/skin/dugme*.webp).
#
#   "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b -P scripts/art/bake_buttons.py
#   ... -- --only=dugme,dugme-secili
#   python scripts/art/bake_buttons.py --pack     (PNG → WebP, 9 dilim kaydırması)
#
# Neden (Kerem 2026-12-02): "grafiksel olarak wow dedirtmesi gerekli, paint gibi durmamalı;
# blenderden 3d model yap, basit bir buton olsa bile". Eski doku tek resimden dilimlenmişti:
# 5 px'lik kenarda pirinç karlanıyor, hâller arasında çerçeve kayıyordu. Burada çerçeve bir
# kere modellenir, hâller yalnız malzeme ve yüksekliktir; yeni saatin daktilo tuşlarıyla aynı
# malzeme (pirinç halka, camlı emaye yüz) ve aynı ışık (üst-sol).
#
# 9 dilim kuralı: dış 16 px sabit, orta yatayda ve dikeyde gerilir. Bu yüzden yüzün ortasında
# yatay değişen hiçbir şey yoktur; parlama yalnız üst kenar boyunca düz bir şerittir.

import math
import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'ui', 'skin')
TMP = os.path.join(ROOT, 'tmp', 'bake-buttons')
W, H = 430, 125
SCALE = 2

# ad: yüz rengi, yüz pürüzü, yüz metali, yüzün yüksekliği, pirinç rengi, pirinç pürüzü, yüz ışıması
STATES = {
    'dugme': dict(face=(0.0038, 0.0120, 0.0230), rough=0.30, metal=0.0, lift=0.0, rim=(0.66, 0.445, 0.18), rim_rough=0.30, gain=0.90),
    'dugme-ustunde': dict(face=(0.0110, 0.0320, 0.0560), rough=0.26, metal=0.0, lift=0.4, rim=(0.86, 0.62, 0.28), rim_rough=0.24, gain=0.86),
    'dugme-basili': dict(face=(0.0018, 0.0056, 0.0110), rough=0.42, metal=0.0, lift=-2.4, rim=(0.50, 0.33, 0.13), rim_rough=0.36, gain=0.72),
    'dugme-kapali': dict(face=(0.0100, 0.0115, 0.0130), rough=0.60, metal=0.0, lift=-0.6, rim=(0.155, 0.145, 0.125), rim_rough=0.55, gain=0.50, tex=1.4),
    'dugme-secili': dict(face=(0.66, 0.43, 0.155), rough=0.34, metal=1.0, lift=-0.8, rim=(0.95, 0.71, 0.34), rim_rough=0.22, glow=0.16, gain=0.86, tex=1.7),
    'dugme-tehlike': dict(face=(0.135, 0.0100, 0.0075), rough=0.28, metal=0.0, lift=0.0, rim=(0.62, 0.42, 0.17), rim_rough=0.30, gain=0.62),
}


def bake():
    import bpy
    from mathutils import Vector

    only = None
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    for a in argv:
        if a.startswith('--only='):
            only = set(a.split('=', 1)[1].split(','))

    def mat(name, base, metal, rough, coat=0.0, glow=0.0, aged=0.0, scratch=0.0):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        b = nt.nodes['Principled BSDF']
        b.inputs['Metallic'].default_value = metal
        b.inputs['Roughness'].default_value = rough
        b.inputs['Base Color'].default_value = (*base, 1)
        if coat:
            b.inputs['Coat Weight'].default_value = coat
            b.inputs['Coat Roughness'].default_value = 0.10
        if glow:
            b.inputs['Emission Color'].default_value = (*base, 1)
            b.inputs['Emission Strength'].default_value = glow
        if aged:
            ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
            ao.inputs['Distance'].default_value = 7.0
            power = nt.nodes.new('ShaderNodeMath')
            power.operation = 'POWER'
            power.inputs[1].default_value = 1.0 / aged
            mix = nt.nodes.new('ShaderNodeMix')
            mix.data_type = 'RGBA'
            mix.inputs['A'].default_value = (base[0] * 0.16, base[1] * 0.13, base[2] * 0.11, 1)
            mix.inputs['B'].default_value = (*base, 1)
            nt.links.new(ao.outputs['AO'], power.inputs[0])
            nt.links.new(power.outputs[0], mix.inputs['Factor'])
            nt.links.new(mix.outputs['Result'], b.inputs['Base Color'])
        if scratch:
            # Pirinçte ince, YATAY fırça izi: yatay gerilince yine yatay kalır, leke olmaz.
            coord = nt.nodes.new('ShaderNodeTexCoord')
            mp = nt.nodes.new('ShaderNodeMapping')
            mp.inputs['Scale'].default_value = (0.02, 1.3, 1.0)
            n = nt.nodes.new('ShaderNodeTexNoise')
            n.inputs['Scale'].default_value = 1.0
            n.inputs['Detail'].default_value = 6.0
            bump = nt.nodes.new('ShaderNodeBump')
            bump.inputs['Strength'].default_value = scratch
            bump.inputs['Distance'].default_value = 0.5
            nt.links.new(coord.outputs['Object'], mp.inputs['Vector'])
            nt.links.new(mp.outputs['Vector'], n.inputs['Vector'])
            nt.links.new(n.outputs['Fac'], bump.inputs['Height'])
            nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
        return m

    def rounded(w, h, r, z=0.0, seg=10):
        pts = []
        for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
            for i in range(seg + 1):
                a = math.radians(a0 + 90 * i / seg)
                pts.append((cx + r * math.cos(a), cy + r * math.sin(a), z))
        return pts

    def lathe(name, rings, m, cap=False):
        """İç içe yuvarlak dikdörtgen halkalarını birbirine diker: (içeri pay, yükseklik) profili."""
        verts, faces = [], []
        n = None
        for inset, z in rings:
            r = max(1.5, 15 - inset)
            ring = rounded(W - 4 - 2 * inset, H - 4 - 2 * inset, r, z)
            n = len(ring)
            verts += ring
        for k in range(len(rings) - 1):
            for i in range(n):
                j = (i + 1) % n
                faces.append((k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i))
        if cap:
            faces.append(tuple((len(rings) - 1) * n + i for i in range(n)))
        me = bpy.data.meshes.new(name)
        me.from_pydata(verts, [], faces)
        me.update()
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        ob.data.materials.append(m)
        for p in me.polygons:
            p.use_smooth = True
        return ob

    def aim(ob, target):
        ob.rotation_euler = (Vector(target) - ob.location).to_track_quat('-Z', 'Y').to_euler()

    for name, s in STATES.items():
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
        r.resolution_x, r.resolution_y, r.resolution_percentage = W * SCALE, H * SCALE, 100
        sc.view_settings.view_transform = 'Standard'
        sc.cycles.device = 'CPU'
        sc.cycles.samples = 192
        sc.cycles.use_denoising = True
        world = bpy.data.worlds.new('ortam')
        world.use_nodes = True
        world.node_tree.nodes['Background'].inputs[0].default_value = (0.16, 0.19, 0.23, 1)
        world.node_tree.nodes['Background'].inputs[1].default_value = 0.34
        sc.world = world

        brass = mat('pirinc', s['rim'], 1.0, s['rim_rough'], aged=0.75, scratch=0.10)
        groove = mat('oyuk', (0.004, 0.004, 0.005), 0.0, 0.9)
        face = mat('yuz', s['face'], s['metal'], s['rough'], coat=0.0 if s['metal'] else 1.0, glow=s.get('glow', 0.0), scratch=0.10 if s['metal'] else 0.0)

        # Pirinç halka: yarım yuvarlak profil (dıştan tepeye, tepeden oyuğa). 9 px kaynak = 2.8 px ekran.
        prof = []
        for i in range(13):
            t = i / 12
            prof.append((t * 9.0, 4.0 * math.sin(math.pi * t) + 1.2))
        lathe('halka', [(0, -6.0)] + prof + [(9.0, -5.0)], brass)
        # Oyuk: yüzle halka arasındaki kara gölge payı.
        lathe('oyuk', [(8.6, -3.0), (13.0, -3.0)], groove)
        # Yüz: bombeli tuş. Kenarı 7 px'te yükselir, ortası düzdür (gerilebilir).
        z = s['lift'] - 1.2
        rise = []
        for i in range(9):
            t = i / 8
            rise.append((11.2 + t * 8.0, z - 3.2 + 4.2 * math.sin(t * math.pi / 2)))
        lathe('yuz', rise, face)
        # Yüzün ortası yalnız DİKEYDE bombelidir: ışık üstten alta yuvarlanır, yatay gerilince
        # leke olmaz. Düz kapak "düz boya" okunuyordu.
        inset, top = rise[-1]
        hw, hh = (W - 4) / 2 - inset + 0.6, (H - 4) / 2 - inset + 0.6
        verts, faces, N = [], [], 24
        for i in range(N + 1):
            v = -1 + 2 * i / N
            zz = top - 0.05 + 2.6 * (1 - v * v)
            verts += [(-hw, v * hh, zz), (hw, v * hh, zz)]
        for i in range(N):
            faces.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2))
        me = bpy.data.meshes.new('kapak')
        me.from_pydata(verts, [], faces)
        me.update()
        for pl in me.polygons:
            pl.use_smooth = True
        kap = bpy.data.objects.new('kapak', me)
        sc.collection.objects.link(kap)
        me.materials.append(face)

        key = bpy.data.lights.new('anahtar', 'SUN')
        key.energy, key.angle = 3.6, math.radians(22)
        kob = bpy.data.objects.new('anahtar', key)
        kob.location = (-0.55, 1.25, 1.5)
        sc.collection.objects.link(kob)
        aim(kob, (0, 0, 0))
        # Üst kenardaki cam parlaması: yatay, geniş ışık kutusu; yalnız bombenin üst eğimi onu görür.
        strip = bpy.data.lights.new('serit', 'AREA')
        strip.shape, strip.size, strip.size_y, strip.energy = 'RECTANGLE', 1600, 120, 1.0e6
        sob = bpy.data.objects.new('serit', strip)
        sob.location = (0, 430, 260)
        sc.collection.objects.link(sob)
        aim(sob, (0, 20, 0))
        fill = bpy.data.lights.new('dolgu', 'SUN')
        fill.energy, fill.angle = 0.35, math.radians(60)
        fob = bpy.data.objects.new('dolgu', fill)
        fob.location = (0.8, -1.0, 1.2)
        sc.collection.objects.link(fob)
        aim(fob, (0, 0, 0))

        cam = bpy.data.cameras.new('kamera')
        cam.type, cam.ortho_scale, cam.clip_end = 'ORTHO', W, 2000
        cob = bpy.data.objects.new('kamera', cam)
        cob.location = (0, 0, 600)
        sc.collection.objects.link(cob)
        sc.camera = cob

        os.makedirs(TMP, exist_ok=True)
        r.filepath = os.path.join(TMP, name + '.png')
        bpy.ops.render.render(write_still=True)
        print('[buttons]', name, flush=True)


def pack():
    """Yüzün DOKUSU: çizikli, lekeli metal (Kerem: "eskiden textureliydi, şu an dümdüz").

    Işık Blender'dan (bombe, kenar parlaması, oyuk), malzeme ilk doku sayfasından gelir: eski
    yüzün çizik ve lekeleri yerel karşıtlığı artırılarak yeni yüzün üstüne çarpılır. Kaynak
    git'teki ilk sürümdür, betik kaç kere koşsa aynı sonucu verir.
    """
    import io
    import subprocess
    import numpy as np
    from PIL import Image, ImageFilter
    KAYNAK = 'd53512b'
    EDGE = 13.2     # yüzün başladığı yer (kaynak px)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float64)
    ex = np.minimum(xx, W - 1 - xx)
    ey = np.minimum(yy, H - 1 - yy)
    mask = np.clip(np.minimum(ex, ey) - EDGE + 0.5, 0, 1)[..., None]
    for name, st in STATES.items():
        src = os.path.join(TMP, name + '.png')
        if not os.path.exists(src):
            continue
        img = Image.open(src).convert('RGBA').resize((W, H), Image.LANCZOS)
        new = np.asarray(img).astype(np.float64) / 255
        raw = subprocess.run(['git', 'show', f'{KAYNAK}:assets/ui/skin/{name}.webp'], cwd=ROOT, capture_output=True).stdout
        old = Image.open(io.BytesIO(raw)).convert('RGB').resize((W, H), Image.LANCZOS)
        # Eski yüzün kendi kenarı (ilk 14 px) atılır, içi yeni yüze oturtulur.
        e = int(round(EDGE))
        tex = old.crop((14, 14, W - 14, H - 14)).resize((W - 2 * e, H - 2 * e), Image.LANCZOS)
        full = Image.new('RGB', (W, H))
        full.paste(tex, (e, e))
        t = np.asarray(full).astype(np.float64) / 255
        blur = np.asarray(full.filter(ImageFilter.GaussianBlur(9))).astype(np.float64) / 255
        lum = lambda a: a @ np.array([0.2126, 0.7152, 0.0722])
        inner = mask[..., 0] > 0.5
        # Yüksek sıklık (çizik) ve alçak sıklık (leke, ortası açık kenarı koyu) ayrı ölçeklenir.
        hi = (lum(t) + 0.02) / (lum(blur) + 0.02)
        lo = (lum(blur) + 0.02) / (np.median(lum(blur)[inner]) + 0.02)
        k = st.get('tex', 1.9)
        shade = lum(new[..., :3])
        shade = shade / max(np.median(shade[inner]), 1e-4)
        gain = np.power(hi, k) * np.power(np.clip(lo, 0.45, 1.28), 0.6) * np.power(np.clip(shade, 0.35, 1.7), 0.7)
        base = np.median(t[inner], axis=0) * st.get('gain', 1.0)
        face = np.clip(base[None, None, :] * gain[..., None], 0, 1)
        # Kenar parlaması Blender'dan aynen: bombenin üst sırtı dokunun üstünde kalır.
        rim_hi = np.clip(shade - 1.5, 0, 1.0)[..., None] * 0.08
        face = np.clip(face + rim_hi * np.array([1.0, 0.98, 0.94]), 0, 1)
        # Çerçevede kararma ve çentik: düz boru gibi durmasın (tohum sabit, her hâlde aynı iz).
        rng = np.random.default_rng(1900)
        fine = Image.fromarray((rng.random((H, W)) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.1))
        wide = Image.fromarray((rng.random((H // 6, W // 6)) * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC)
        wear = 1 + (np.asarray(fine).astype(np.float64) / 255 - 0.5) * 0.7 + (np.asarray(wide).astype(np.float64) / 255 - 0.5) * 0.34
        rim = np.clip(new[..., :3] * np.clip(wear, 0.62, 1.3)[..., None] * 0.98, 0, 1)
        rgb = rim * (1 - mask) + face * mask
        out = np.concatenate([rgb, new[..., 3:4]], axis=-1)
        Image.fromarray((out * 255 + 0.5).astype(np.uint8), 'RGBA').save(os.path.join(OUT, name + '.webp'), 'WEBP', quality=97, method=6)
        print('ok', name)


if '--pack' in sys.argv:
    pack()
else:
    bake()
