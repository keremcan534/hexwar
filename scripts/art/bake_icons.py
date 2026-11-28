"""Harita ikonları Blender'da (2026-11-28, Kerem: "arayüzdeki yapay zekalığı söküp atmamız gerekli,
gerekirse ikonları 3d blenderde yap"). Codex/ChatGPT sayfalarındaki ikonlar her parçada ayrı ışık ve
ayrı pirinç taşıyordu, küçükte çamurlaşıyordu. Burada her ikon prosedürel, basit, kalın geometridir;
TEK malzeme seti (eskitilmiş pirinç + koyu emaye, gerekirse tek renk emaye), TEK ışık (sol üst anahtar
+ yumuşak dolgu), dik ortografik kamera, saydam zemin; iki kat çözünürlükte pişer, sonra küçülür.

    python scripts/art/bake_icons.py            # Blender'ı başsız çağırır, sonra küçültüp yazar
    python scripts/art/bake_icons.py city pin   # yalnız adı geçenler

Aynı dosya iki yerde koşar: Blender içinde (bpy varsa) sahneyi kurup PNG pişirir; sistem
Python'unda Blender'ı çağırır ve PNG'leri kırpıp webp'ye çevirir (Blender'ın Python'unda PIL yok).
"""
import math
import os
import subprocess
import sys
import tempfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
BLENDER = r'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe'

# ad: (hedef klasör, çıktı boyu, kırpma). 'fixed' = çerçeve sabit kalır (kodda ölçü sabitleri var).
TARGETS = {
    'province': ('assets/icons/map-marks', 240, 'trim'),
    'capital': ('assets/icons/map-marks', 240, 'trim'),
    'city': ('assets/icons/map-marks', 240, 'trim'),
    'port': ('assets/icons/map-marks', 240, 'trim'),
    'encircled': ('assets/icons/map-marks', 240, 'trim'),
    'rally': ('assets/icons/map-marks', 240, 'trim'),
    'reorg': ('assets/icons/map-marks', 96, 'trim'),
    'retreat': ('assets/icons/map-marks', 96, 'trim'),
    'attack': ('assets/icons/war-map', 160, 'trim'),
    'defend': ('assets/icons/war-map', 160, 'trim'),
    'goal': ('assets/icons/war-map', 160, 'trim'),
    'shell': ('assets/icons/war-map', 160, 'trim'),
    'pin-green': ('assets/icons/war-map', 256, 'fixed'),
    'pin-amber': ('assets/icons/war-map', 256, 'fixed'),
    'pin-red': ('assets/icons/war-map', 256, 'fixed'),
    'pin-grey': ('assets/icons/war-map', 256, 'fixed'),
    # Ok dokuları denendi, varsayılan sette değil: düz emaye şerit fırça dokulu eski şeritten daha
    # "Paint" duruyordu. Adıyla istenirse pişer: python scripts/art/bake_icons.py arrow fill_
    'arrow_head': ('assets/icons/arrows', 480, 'fixed'),
    'fill_orange': ('assets/icons/arrows', 512, 'fixed'),
    'fill_red': ('assets/icons/arrows', 512, 'fixed'),
}


OPT_IN = {'arrow_head', 'fill_orange', 'fill_red'}


# --- Sistem Python'u: Blender'ı çağır, sonra küçült ----------------------------------------------

def post(raw_dir, names):
    from PIL import Image
    for name in names:
        src = os.path.join(raw_dir, name + '.png')
        if not os.path.exists(src):
            print('EKSIK', name)
            continue
        out_dir, size, mode = TARGETS[name]
        im = Image.open(src).convert('RGBA')
        if mode == 'trim':
            box = im.getchannel('A').point(lambda a: 255 if a > 6 else 0).getbbox()
            pad = 4
            im = im.crop((max(0, box[0] - pad), max(0, box[1] - pad), min(im.width, box[2] + pad), min(im.height, box[3] + pad)))
            im.thumbnail((size, size), Image.LANCZOS)
        else:
            im = im.resize((size, round(size * im.height / im.width)), Image.LANCZOS)
        dest = os.path.join(ROOT, out_dir, name + '.webp')
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        im.save(dest, 'WEBP', quality=92, method=6)
        print('  ', name, im.size, '->', os.path.relpath(dest, ROOT))


def main_host():
    only = sys.argv[1:]
    names = [n for n in TARGETS if (any(o in n for o in only) if only else n not in OPT_IN)]
    raw = tempfile.mkdtemp(prefix='ikon-')
    cmd = [BLENDER, '-b', '--factory-startup', '-P', os.path.abspath(__file__), '--', raw, ','.join(names)]
    log = subprocess.run(cmd, capture_output=True, text=True, encoding='utf-8', errors='replace')
    tail = [l for l in log.stdout.splitlines() if l.startswith(('PISTI', 'HATA', 'Error', 'Traceback'))]
    print('\n'.join(tail[-40:]))
    if log.returncode:
        print(log.stdout[-2000:], log.stderr[-2000:])
        raise SystemExit('blender başarısız')
    post(raw, names)


# --- Blender içi ---------------------------------------------------------------------------------

SUPERSAMPLE = 2


def blender_main():
    import bpy
    from mathutils import Vector

    argv = sys.argv[sys.argv.index('--') + 1:]
    out_dir, names = argv[0], argv[1].split(',')

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    try:
        bpy.ops.preferences.addon_enable(module='cycles')
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'OPTIX'
        prefs.get_devices()
        gpu = False
        for device in prefs.devices:
            device.use = device.type == 'OPTIX'
            gpu = gpu or device.use
    except Exception:
        gpu = False

    r = scene.render
    r.engine = 'CYCLES'
    r.film_transparent = True
    r.resolution_percentage = 100
    r.image_settings.file_format = 'PNG'
    r.image_settings.color_mode = 'RGBA'
    r.image_settings.color_depth = '8'
    c = scene.cycles
    c.device = 'GPU' if gpu else 'CPU'
    c.samples = 48
    c.use_adaptive_sampling = True
    c.adaptive_threshold = 0.02
    c.use_denoising = True
    c.max_bounces = 4
    c.glossy_bounces = 2
    c.pixel_filter_type = 'BLACKMAN_HARRIS'
    c.filter_width = 1.5
    c.seed = 7
    # Standart dönüşüm: AgX pirinci soldurup emayeyi griye çekiyordu; renkler burada seçilir.
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'

    cam_data = bpy.data.cameras.new('kamera')
    cam_data.type = 'ORTHO'
    cam = bpy.data.objects.new('kamera', cam_data)
    scene.collection.objects.link(cam)
    cam.location = (0, 0, 10)
    scene.camera = cam

    def sun(name, travel, energy, angle, shadow=True, color=(1.0, 0.96, 0.9)):
        data = bpy.data.lights.new(name, 'SUN')
        data.energy = energy
        data.angle = math.radians(angle)
        data.color = color
        if not shadow:
            if hasattr(data, 'use_shadow'):
                data.use_shadow = False
            if hasattr(data, 'cycles') and hasattr(data.cycles, 'cast_shadow'):
                data.cycles.cast_shadow = False
        obj = bpy.data.objects.new(name, data)
        scene.collection.objects.link(obj)
        obj.rotation_mode = 'QUATERNION'
        obj.rotation_quaternion = (-Vector(travel).normalized()).to_track_quat('Z', 'Y')

    # Tek ışık düzeni: sol üstten anahtar (kabartmanın sol üst kenarı parlar, sağ alt kararır),
    # sağ alttan gölgesiz zayıf dolgu (koyu yüz ölü siyah kalmasın).
    sun('anahtar', (1.0, -1.0, -1.35), 3.2, 12)
    sun('dolgu', (-0.8, 0.9, -2.2), 0.55, 30, shadow=False, color=(0.85, 0.9, 1.0))
    world = bpy.data.worlds.new('oda')
    try:
        world.use_nodes = True
    except Exception:
        pass
    bg = world.node_tree.nodes['Background']
    bg.inputs[0].default_value = (0.62, 0.58, 0.52, 1)
    bg.inputs[1].default_value = 0.85
    scene.world = world

    # --- Malzeme seti ---
    def material(name, color, metallic, rough, noise=0.0):
        m = bpy.data.materials.new(name)
        try:
            m.use_nodes = True
        except Exception:
            pass
        nt = m.node_tree
        p = nt.nodes.get('Principled BSDF')
        p.inputs['Base Color'].default_value = (*color, 1)
        p.inputs['Metallic'].default_value = metallic
        p.inputs['Roughness'].default_value = rough
        if noise:
            # Eskitme: pürüzlülükte ince döküm kumu; ayna gibi düz pirinç plastik okunuyordu.
            tex = nt.nodes.new('ShaderNodeTexNoise')
            tex.inputs['Scale'].default_value = 60.0
            tex.inputs['Detail'].default_value = 6.0
            rng = nt.nodes.new('ShaderNodeMapRange')
            rng.inputs['To Min'].default_value = rough - noise
            rng.inputs['To Max'].default_value = rough + noise
            nt.links.new(tex.outputs['Fac'], rng.inputs['Value'])
            nt.links.new(rng.outputs['Result'], p.inputs['Roughness'])
        return m

    BRASS = material('pirinc', (0.56, 0.36, 0.10), 1.0, 0.36, noise=0.08)
    ENAMEL = material('emaye', (0.0015, 0.0017, 0.002), 0.0, 0.7)
    # Emaye yansıması kısık: oda ışığını yansıtınca koyu levha griye dönüyordu.
    ENAMEL.node_tree.nodes.get('Principled BSDF').inputs['Specular IOR Level'].default_value = 0.12
    STEEL = material('celik', (0.34, 0.50, 0.64), 1.0, 0.34, noise=0.06)
    AMBER = material('kehribar', (0.72, 0.40, 0.07), 1.0, 0.34, noise=0.06)
    ENAMELS = {
        'green': material('yesil', (0.05, 0.17, 0.035), 0.0, 0.42),
        'amber': material('sari', (0.50, 0.22, 0.015), 0.0, 0.42),
        'red': material('kirmizi', (0.36, 0.035, 0.018), 0.0, 0.42),
        'grey': material('gri', (0.07, 0.085, 0.095), 0.0, 0.42),
        'orange': material('turuncu', (0.70, 0.20, 0.012), 0.0, 0.40),
        'arrowred': material('okkirmizi', (0.40, 0.03, 0.015), 0.0, 0.40),
    }

    made = []

    # --- Geometri yardımcıları ---
    def shape(splines, mat, z=0.09, depth=0.035, bevel=0.018):
        """2B çokgen(ler) → kabartma: kalınlık + yuvarlak pah. İç içe çokgen delik olur."""
        cu = bpy.data.curves.new('sekil', 'CURVE')
        cu.dimensions = '2D'
        cu.fill_mode = 'BOTH'
        cu.extrude = depth
        cu.bevel_depth = bevel
        cu.bevel_resolution = 4
        for pts in splines:
            sp = cu.splines.new('POLY')
            sp.points.add(len(pts) - 1)
            for i, (x, y) in enumerate(pts):
                sp.points[i].co = (x, y, 0, 1)
            sp.use_cyclic_u = True
        obj = bpy.data.objects.new('sekil', cu)
        obj.location = (0, 0, z)
        cu.materials.append(mat)
        scene.collection.objects.link(obj)
        made.append(obj)
        return obj

    def circle(cx, cy, rad, n=96, a0=0.0, a1=2 * math.pi):
        return [(cx + rad * math.cos(a0 + (a1 - a0) * i / n), cy + rad * math.sin(a0 + (a1 - a0) * i / n)) for i in range(n)]

    def ring(cx, cy, r_out, r_in, mat, **kw):
        return shape([circle(cx, cy, r_out), circle(cx, cy, r_in)[::-1]], mat, **kw)

    def rect(x0, y0, x1, y1):
        return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]

    def plaque(rim=BRASS):
        """Ortak levha: koyu emaye disk + düz pirinç kenar (boncuk, tırtıl, çelenk YOK)."""
        shape([circle(0, 0, 0.95)], ENAMEL, z=0.0, depth=0.04, bevel=0.0)
        ring(0, 0, 1.0, 0.86, rim, z=0.05, depth=0.045, bevel=0.022)

    def pennant(x0, y0, s, mat, z=0.09):
        shape([rect(x0 - 0.045 * s, y0 - 0.62 * s, x0 + 0.045 * s, y0 + 0.50 * s)], mat, z=z)
        shape([circle(x0, y0 + 0.56 * s, 0.085 * s, n=48)], mat, z=z + 0.01)
        shape([[(x0 + 0.03 * s, y0 + 0.47 * s), (x0 + 0.92 * s, y0 + 0.47 * s), (x0 + 0.60 * s, y0 + 0.20 * s),
                (x0 + 0.92 * s, y0 - 0.07 * s), (x0 + 0.03 * s, y0 - 0.07 * s)]], mat, z=z)

    def star(cx, cy, ro, ri, mat):
        pts = []
        for i in range(10):
            a = math.pi / 2 + i * math.pi / 5
            rr = ro if i % 2 == 0 else ri
            pts.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
        shape([pts], mat)

    def anchor(mat):
        ring(0, 0.50, 0.135, 0.07, mat)
        shape([rect(-0.058, -0.50, 0.058, 0.38)], mat)
        shape([rect(-0.30, 0.22, 0.30, 0.31)], mat)
        cy, a0, a1 = 0.06, math.radians(203), math.radians(337)
        outer = circle(0, cy, 0.53, n=48, a0=a0, a1=a1)
        inner = circle(0, cy, 0.42, n=48, a0=a0, a1=a1)[::-1]
        shape([outer + inner], mat)
        for a, sgn in ((a0, -1), (a1, 1)):
            # Uç: yayın ucundan teğet boyunca yukarı-dışarı sivrilen fluke.
            mx, my = 0.475 * math.cos(a), cy + 0.475 * math.sin(a)
            nx, ny = math.cos(a), math.sin(a)
            tx, ty = (math.sin(a), -math.cos(a)) if sgn < 0 else (-math.sin(a), math.cos(a))
            shape([[(mx - nx * 0.11, my - ny * 0.11), (mx + nx * 0.12, my + ny * 0.12),
                    (mx + tx * 0.24 + nx * 0.04, my + ty * 0.24 + ny * 0.04)]], mat)

    def sabre(sgn, mat):
        """Eğri süvari kılıcı: kabza sol altta (sgn=1) ya da sağ altta, uç karşı üst köşede."""
        p0, p1, p2 = (-0.44, -0.40), (0.30, -0.18), (0.52, 0.56)
        left, right = [], []
        n = 40
        for i in range(n + 1):
            t = i / n
            x = (1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0]
            y = (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1]
            dx = 2 * (1 - t) * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0])
            dy = 2 * (1 - t) * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1])
            ln = math.hypot(dx, dy)
            nx, ny = -dy / ln, dx / ln
            w = 0.10 * (1 - t ** 4) + 0.006
            left.append((x + nx * w, y + ny * w))
            right.append((x - nx * w * 0.55, y - ny * w * 0.55))
        pts = left + right[::-1]
        pts = [(sgn * x, y) for x, y in pts]
        if sgn < 0:
            pts = pts[::-1]
        shape([pts], mat)
        # Kabza: kısa sap, çapraz siper, topuz.
        dx, dy = p1[0] - p0[0], p1[1] - p0[1]
        ln = math.hypot(dx, dy)
        ux, uy = dx / ln, dy / ln
        gx, gy = p0[0] - ux * 0.20, p0[1] - uy * 0.20
        grip = [(p0[0] - uy * 0.05, p0[1] + ux * 0.05), (p0[0] + uy * 0.05, p0[1] - ux * 0.05),
                (gx + uy * 0.05, gy - ux * 0.05), (gx - uy * 0.05, gy + ux * 0.05)]
        guard = [(p0[0] - uy * 0.14 - ux * 0.04, p0[1] + ux * 0.14 - uy * 0.04),
                 (p0[0] + uy * 0.14 - ux * 0.04, p0[1] - ux * 0.14 - uy * 0.04),
                 (p0[0] + uy * 0.14 + ux * 0.04, p0[1] - ux * 0.14 + uy * 0.04),
                 (p0[0] - uy * 0.14 + ux * 0.04, p0[1] + ux * 0.14 + uy * 0.04)]
        for poly in (grip, guard):
            q = [(sgn * x, y) for x, y in poly]
            shape([q if sgn > 0 else q[::-1]], mat, z=0.11)
        shape([circle(sgn * (gx - ux * 0.02), gy - uy * 0.02, 0.05, n=40)], mat, z=0.11)

    def teardrop(rh, length, cx=0.0, n=72):
        t = math.acos(rh / length)
        pts = [(cx + length, 0.0)]
        for i in range(n + 1):
            a = t + (2 * math.pi - 2 * t) * i / n
            pts.append((cx + rh * math.cos(a), rh * math.sin(a)))
        return pts

    def chain(mat):
        """Kuşatma: üstte boşluğu olan kalın halka zinciri; her ikinci halka yandan görünür."""
        n = 9
        gap = math.radians(58)
        span = 2 * math.pi - gap
        for i in range(n):
            a = math.pi / 2 + gap / 2 + span * (i + 0.5) / n
            x, y = 0.64 * math.cos(a), 0.64 * math.sin(a)
            bpy.ops.mesh.primitive_torus_add(major_radius=0.15, minor_radius=0.072, major_segments=48,
                                             minor_segments=16, location=(x, y, 0.12 + 0.05 * (i % 2)))
            link = bpy.context.object
            link.scale = (1.4, 1.0, 1.0)
            # Halkalar düz yatar, biri ötekinin üstüne biner: yandan görünen (dik) halka 16 px'te
            # kopuk çizgi gibi okunuyordu.
            link.rotation_euler = (0.0, 0.0, a + math.pi / 2)
            bpy.ops.object.shade_smooth()
            link.data.materials.append(mat)
            made.append(link)

    def stud(mat):
        """State işareti: dört yüzlü pirinç baklava, yüzleri ışıkla ayrılır."""
        w, h, d = 0.62, 0.82, 0.32
        verts = [(0, h, 0), (w, 0, 0), (0, -h, 0), (-w, 0, 0), (0, 0, d)]
        faces = [(0, 4, 1), (1, 4, 2), (2, 4, 3), (3, 4, 0), (0, 1, 2, 3)]
        me = bpy.data.meshes.new('baklava')
        me.from_pydata(verts, [], faces)
        me.update()
        obj = bpy.data.objects.new('baklava', me)
        scene.collection.objects.link(obj)
        me.materials.append(mat)
        bev = obj.modifiers.new('pah', 'BEVEL')
        bev.width = 0.025
        bev.segments = 3
        made.append(obj)

    # --- İkonlar ---
    def build(name):
        frame = (0.0, 0.0, 2.16, 1.0)  # merkez x, y, ortho ölçü, en/boy oranı (en/boy)
        if name == 'capital':
            plaque()
            star(0, -0.02, 0.64, 0.27, BRASS)
        elif name == 'city':
            plaque()
            shape([[(-0.62, -0.42), (-0.62, -0.06), (-0.38, 0.18), (-0.13, -0.03), (-0.13, 0.24), (0.0, 0.64),
                    (0.13, 0.24), (0.13, -0.03), (0.38, 0.18), (0.62, -0.06), (0.62, -0.42)]], BRASS)
        elif name == 'port':
            plaque()
            anchor(BRASS)
        elif name == 'province':
            stud(BRASS)
        elif name == 'encircled':
            chain(BRASS)
        elif name == 'rally':
            pennant(-0.42, 0.0, 1.3, BRASS, z=0.0)
            frame = (0.08, 0.04, 2.0, 1.0)
        elif name == 'reorg':
            plaque(STEEL)
            shape([rect(-0.44, 0.42, 0.44, 0.58)], STEEL)
            shape([rect(-0.44, -0.58, 0.44, -0.42)], STEEL)
            shape([[(-0.34, 0.42), (0.34, 0.42), (0.07, 0.0), (0.34, -0.42), (-0.34, -0.42), (-0.07, 0.0)]], STEEL)
        elif name == 'retreat':
            plaque(AMBER)
            for x0 in (-0.55, -0.10):
                T = 0.21
                shape([[(x0, 0), (x0 + 0.44, 0.46), (x0 + 0.44 + T, 0.46), (x0 + T, 0), (x0 + 0.44 + T, -0.46),
                        (x0 + 0.44, -0.46)]], AMBER)
        elif name == 'attack':
            plaque()
            sabre(1, BRASS)
            sabre(-1, BRASS)
        elif name == 'defend':
            plaque()
            # Kapı ayrı delik değil, dış hattın girintisi: alt kenara değen delik dolguyu bozar.
            arch = circle(0, -0.16, 0.15, n=24, a0=math.pi, a1=0.0)
            shape([[(-0.42, -0.55), (-0.15, -0.55), (-0.15, -0.16)] + arch[1:] +
                   [(0.15, -0.16), (0.15, -0.55), (0.42, -0.55), (0.42, 0.52), (0.24, 0.52), (0.24, 0.32),
                    (0.09, 0.32), (0.09, 0.52), (-0.09, 0.52), (-0.09, 0.32), (-0.24, 0.32), (-0.24, 0.52),
                    (-0.42, 0.52)]], BRASS)
        elif name == 'goal':
            plaque()
            pennant(-0.30, 0.0, 0.92, BRASS)
        elif name == 'shell':
            plaque()
            nose = [(0.21 * (1 - t / 16) ** 0.55 if t < 16 else 0.0, 0.08 + 0.56 * t / 16) for t in range(17)]
            body = [(-0.21, -0.58), (0.21, -0.58)] + nose + [(-x, y) for x, y in nose[::-1][1:]]
            shape([body], BRASS)
            shape([rect(-0.235, -0.46, 0.235, -0.36)], BRASS, z=0.11)
        elif name.startswith('pin-'):
            enamel = ENAMELS[name[4:]]
            rh, ln = 0.5, 1.16
            shape([teardrop(rh, ln), teardrop(rh - 0.075, ln - 0.15)[::-1]], BRASS, z=0.05, depth=0.045, bevel=0.02)
            shape([teardrop(rh - 0.06, ln - 0.13), circle(0, 0, 0.29)[::-1]], enamel, z=0.0, depth=0.04, bevel=0.0)
            shape([circle(0, 0, 0.30)], ENAMEL, z=-0.02, depth=0.03, bevel=0.0)
            ring(0, 0, 0.31, 0.265, BRASS, z=0.05, depth=0.035, bevel=0.015)
            # Kare çerçeve: renderer PIN_ART bu orana göre ölçülüdür.
            frame = (0.33, 0.0, 1.78, 1.0)
        elif name == 'arrow_head':
            outer = [(-1.0, -1.0), (1.0, 0.0), (-1.0, 1.0)]
            inner = [(-0.88, -0.80), (0.74, 0.0), (-0.88, 0.80)]
            shape([outer, inner[::-1]], BRASS, z=0.05, depth=0.04, bevel=0.02)
            shape([inner], ENAMELS['orange'], z=0.0, depth=0.04, bevel=0.0)
            frame = (0.0, 0.0, 2.08, 1.0)
        elif name in ('fill_orange', 'fill_red'):
            mat = ENAMELS['orange' if name == 'fill_orange' else 'arrowred']
            # Kenarları pahlı uzun emaye şerit; x'te çerçeveyi aşar, yol boyunca dikişsiz tekrar eder.
            shape([rect(-4.0, -0.41, 4.0, 0.41)], mat, z=0.0, depth=0.06, bevel=0.09)
            frame = (0.0, 0.0, 4.0, 4.0)
        return frame

    for name in names:
        for obj in list(scene.collection.objects):
            if obj.type in ('MESH', 'CURVE'):
                bpy.data.objects.remove(obj, do_unlink=True)
        made.clear()
        frame = build(name)
        cx, cy, scale, aspect = frame
        cam.location = (cx, cy, 10)
        cam_data.ortho_scale = scale
        base = 512 if name not in ('arrow_head',) else 480
        if name.startswith('pin-'):
            base = 256
        r.resolution_x = base * SUPERSAMPLE
        r.resolution_y = round(base * SUPERSAMPLE / aspect)
        r.filepath = os.path.join(out_dir, name + '.png')
        bpy.ops.render.render(write_still=True)
        print('PISTI', name, r.resolution_x, r.resolution_y)


if __name__ == '__main__':
    try:
        import bpy  # noqa: F401
        IN_BLENDER = True
    except ImportError:
        IN_BLENDER = False
    if IN_BLENDER:
        blender_main()
    else:
        main_host()
