# Üst çubuğun mekanik parçaları: döner rakamlı saat ve künye sancağının çubuğu.
#
#   "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b -P scripts/art/bake_hud_parts.py
#   ... -- --only=counter,lever      yalnız bu parçalar
#
# Neden Blender (2026-11-28, Kerem: "arayüzdeki yapay zekalığı söküp atmamız gerekli,
# gerekirse ikonları 3d blenderde yap"): üretilmiş resimlerde her parçanın ışığı ve
# malzemesi ayrı düşüyordu. Burada her parça aynı malzemeden (eskitilmiş pirinç, koyu
# çelik, siyah emaye), aynı ışıkla (üst-sol anahtar + yumuşak dolgu) ve ortografik
# kamerayla pişer; ölçüler CSS pikselidir, resim 2 katı çözünürlükte yazılır.
# Yazı yok: rakam, ay adı ve hız numaraları CSS'te yazılır (dil ve tarih değişir).
#
# Çıktı: assets/ui/clock2/*.png (saydam zemin), assets/flag/rod.png, clamp.png.

import math
import os
import sys

import bpy

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT_CLOCK = os.path.join(ROOT, 'assets', 'ui', 'clock2')
OUT_FLAG = os.path.join(ROOT, 'assets', 'flag')
SCALE = 2          # resim / CSS pikseli
SAMPLES = int(os.environ.get('HUD_SAMPLES', 96))

# --- Ölçüler (CSS pikseli) -------------------------------------------------------
# Saat levhası 312×62; sayaç 146×30 (gün 30, ay 44, yıl 56 pencere); kol bankası
# 86×44; şalter 30×50; düğme 22×22. hud.css "DÖNER SAYAÇ" bu sayılarla konumlar.
CLOCK = {'w': 312, 'h': 62}
COUNTER = {'border': 4, 'gap': 4, 'win_h': 22, 'wins': (30, 44, 56)}
BANK = {'w': 86, 'h': 44, 'slots': 5}
LEVER = {'w': 16, 'h': 44}
SWITCH = {'w': 30, 'h': 50}
BUTTON = 22
ROD = {'w': 400, 'h': 18, 'cap': 30}
CLAMP = {'w': 14, 'h': 22}


def parse_only():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    for arg in argv:
        if arg.startswith('--only='):
            return set(arg.split('=', 1)[1].split(','))
    return None


def log(*parts):
    print('[hud-parts]', *parts, flush=True)


# --- Sahne -----------------------------------------------------------------------


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.preferences.addon_enable(module='cycles')
    scene = bpy.context.scene
    r = scene.render
    r.engine = 'CYCLES'
    r.film_transparent = True
    r.image_settings.file_format = 'PNG'
    r.image_settings.color_mode = 'RGBA'
    r.image_settings.color_depth = '8'
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = SAMPLES
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 4
    world = bpy.data.worlds.new('ortam')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.3, 0.3, 0.31, 1)
    world.node_tree.nodes['Background'].inputs[1].default_value = 1.0
    scene.world = world
    return scene


def lights(scene, w, h):
    """Tek ışık düzeni: üst-soldan yumuşak anahtar güneş, sağ-alttan zayıf dolgu.

    Güneş (uzaklıkla sönmez): parçaların ölçüsü piksel birimi olduğundan alan ışığı
    her parçada ayrı ayarlanmak zorunda kalıyordu; aynı ışık her parçada aynı olsun.
    """
    key = bpy.data.lights.new('anahtar', 'SUN')
    key.energy = 4.2
    key.angle = math.radians(28)
    kob = bpy.data.objects.new('anahtar', key)
    kob.location = (-1, 1, 1.6)
    scene.collection.objects.link(kob)
    aim(kob, (0, 0, 0))
    fill = bpy.data.lights.new('dolgu', 'SUN')
    fill.energy = 0.7
    fill.angle = math.radians(60)
    fob = bpy.data.objects.new('dolgu', fill)
    fob.location = (1.2, -1.0, 1.0)
    scene.collection.objects.link(fob)
    aim(fob, (0, 0, 0))


def aim(ob, target):
    from mathutils import Vector
    direction = Vector(target) - ob.location
    ob.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()


def camera(scene, w, h):
    data = bpy.data.cameras.new('kamera')
    data.type = 'ORTHO'
    data.ortho_scale = max(w, h)
    cam = bpy.data.objects.new('kamera', data)
    cam.location = (0, 0, 500)
    scene.collection.objects.link(cam)
    scene.camera = cam
    data.clip_end = 2000
    r = scene.render
    r.resolution_x = int(round(w * SCALE))
    r.resolution_y = int(round(h * SCALE))
    r.resolution_percentage = 100


# --- Malzemeler ------------------------------------------------------------------


def material(name, base, metallic, rough, aged=0.0, noise_scale=0.18, cavity=(0.16, 0.11, 0.05), bump=0.0):
    """İlkesel BSDF; `aged` > 0 ise oyuklar (AO) koyu bronza döner, pürüz gürültüyle oynar.
    `bump`: ince yüzey kumlanması (döküm/boya dokusu); bilgisayar düzlüğünü kırar."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Metallic'].default_value = metallic
    if bump > 0:
        grain = nt.nodes.new('ShaderNodeTexNoise')
        grain.inputs['Scale'].default_value = 2.4
        grain.inputs['Detail'].default_value = 12.0
        bnode = nt.nodes.new('ShaderNodeBump')
        bnode.inputs['Strength'].default_value = bump
        bnode.inputs['Distance'].default_value = 0.4
        nt.links.new(grain.outputs['Fac'], bnode.inputs['Height'])
        nt.links.new(bnode.outputs['Normal'], bsdf.inputs['Normal'])
    if not aged:
        bsdf.inputs['Base Color'].default_value = (*base, 1)
        bsdf.inputs['Roughness'].default_value = rough
        return mat
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.inputs['Distance'].default_value = 3.0
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.inputs['A'].default_value = (*cavity, 1)
    mix.inputs['B'].default_value = (*base, 1)
    power = nt.nodes.new('ShaderNodeMath')
    power.operation = 'POWER'
    power.inputs[1].default_value = 1.0 / max(aged, 1e-3)
    nt.links.new(ao.outputs['AO'], power.inputs[0])
    nt.links.new(power.outputs[0], mix.inputs['Factor'])
    nt.links.new(mix.outputs['Result'], bsdf.inputs['Base Color'])
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = noise_scale
    noise.inputs['Detail'].default_value = 8.0
    ramp = nt.nodes.new('ShaderNodeMapRange')
    ramp.inputs['From Min'].default_value = 0.3
    ramp.inputs['From Max'].default_value = 0.7
    ramp.inputs['To Min'].default_value = rough * 0.75
    ramp.inputs['To Max'].default_value = min(1.0, rough * 1.4)
    nt.links.new(noise.outputs['Fac'], ramp.inputs['Value'])
    nt.links.new(ramp.outputs['Result'], bsdf.inputs['Roughness'])
    return mat


def mats():
    return {
        'brass': material('pirinc', (0.70, 0.49, 0.21), 1.0, 0.32, aged=0.6, cavity=(0.10, 0.07, 0.03), bump=0.12),
        'brass_dark': material('pirinc_koyu', (0.42, 0.29, 0.12), 1.0, 0.4, aged=0.5, cavity=(0.08, 0.055, 0.025), bump=0.12),
        # Koyu boyalı çelik: metal payı az, yoksa gri ortamı yansıtıp açık griye dönüyordu.
        'steel': material('celik', (0.0065, 0.0085, 0.011), 0.35, 0.6, bump=0.18),
        'enamel': material('emaye', (0.012, 0.013, 0.016), 0.0, 0.3),
        'card': material('kart', (0.0045, 0.005, 0.006), 0.0, 0.6, bump=0.05),
        'slot': material('oyuk', (0.006, 0.006, 0.007), 0.0, 0.8),
    }


# --- Geometri yardımcıları ---------------------------------------------------------


def box(name, w, h, d, z=0.0, x=0.0, y=0.0, bevel=0.0, mat=None, segments=3):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z + d / 2))
    ob = bpy.context.object
    ob.name = name
    ob.scale = (w, h, d)
    bpy.ops.object.transform_apply(scale=True)
    if bevel > 0:
        mod = ob.modifiers.new('pah', 'BEVEL')
        mod.width = bevel
        mod.segments = segments
        mod.limit_method = 'ANGLE'
    if mat:
        ob.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    return ob


def cylinder(name, r, d, x=0.0, y=0.0, z=0.0, axis='Z', mat=None, bevel=0.0, verts=48):
    rot = {'Z': (0, 0, 0), 'X': (0, math.pi / 2, 0), 'Y': (math.pi / 2, 0, 0)}[axis]
    loc = (x, y, z + (d / 2 if axis == 'Z' else 0))
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=d, location=loc, rotation=rot)
    ob = bpy.context.object
    ob.name = name
    if bevel > 0:
        mod = ob.modifiers.new('pah', 'BEVEL')
        mod.width = bevel
        mod.segments = 3
        mod.limit_method = 'ANGLE'
    if mat:
        ob.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    return ob


def sphere(name, r, x=0.0, y=0.0, z=0.0, mat=None, squash=1.0):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=r, location=(x, y, z))
    ob = bpy.context.object
    ob.name = name
    ob.scale = (1, 1, squash)
    if mat:
        ob.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    return ob


def frame(name, w, h, border, d, mat, bevel=0.8):
    """Dört çubuktan pirinç çerçeve (ortası boş)."""
    parts = [
        box(f'{name}-u', w, border, d, y=(h - border) / 2, bevel=bevel, mat=mat),
        box(f'{name}-a', w, border, d, y=-(h - border) / 2, bevel=bevel, mat=mat),
        box(f'{name}-s', border, h - 2 * border + 0.2, d, x=-(w - border) / 2, bevel=bevel, mat=mat),
        box(f'{name}-g', border, h - 2 * border + 0.2, d, x=(w - border) / 2, bevel=bevel, mat=mat),
    ]
    return parts


def screw(name, x, y, z, r, mat):
    head = cylinder(name, r, r * 0.55, x=x, y=y, z=z, mat=mat, bevel=r * 0.25)
    # Yarık: başın üstünde ince koyu kanal (oyuk malzemesi, biraz gömülü).
    slot = box(f'{name}-yarik', r * 1.6, r * 0.28, r * 0.3, x=x, y=y, z=z + r * 0.42, mat=M['slot'])
    slot.rotation_euler = (0, 0, math.radians(35))
    return [head, slot]


def plus_minus(name, z, size, mat, plus=True):
    bars = [box(f'{name}-y', size, size * 0.26, size * 0.22, z=z, bevel=size * 0.06, mat=mat)]
    if plus:
        bars.append(box(f'{name}-d', size * 0.26, size, size * 0.22, z=z, bevel=size * 0.06, mat=mat))
    return bars


# --- Parçalar ----------------------------------------------------------------------


def part_plate():
    w, h = CLOCK['w'], CLOCK['h']
    box('levha', w - 4, h - 4, 3.0, bevel=1.0, mat=M['steel'])
    frame('kenar', w, h, 3.2, 4.2, M['brass'])
    for sx in (-1, 1):
        for sy in (-1, 1):
            screw(f'vida{sx}{sy}', sx * (w / 2 - 7), sy * (h / 2 - 7), 3.0, 1.9, M['brass'])
    return w, h


def part_counter():
    b, g, wh = COUNTER['border'], COUNTER['gap'], COUNTER['win_h']
    wins = COUNTER['wins']
    w = b * 2 + sum(wins) + g * (len(wins) - 1)
    h = b * 2 + wh
    box('taban', w, h, 2.0, bevel=0.6, mat=M['brass_dark'])
    frame('cerceve', w, h, b, 4.4, M['brass'], bevel=1.0)
    x = -w / 2 + b
    for i, ww in enumerate(wins):
        cx = x + ww / 2
        # Pencerenin gölgeli oyuğu ve içinde iki yarım kart: üst yarı biraz önde,
        # ortada ince ayrım (döner kartın menteşesi). Kartlar boş.
        box(f'oyuk{i}', ww, wh, 1.0, x=cx, z=1.6, mat=M['slot'])
        box(f'ust{i}', ww - 2.4, wh / 2 - 0.9, 1.2, x=cx, y=wh / 4 + 0.2, z=2.4, bevel=0.5, mat=M['card'])
        box(f'alt{i}', ww - 2.4, wh / 2 - 0.9, 1.0, x=cx, y=-wh / 4 - 0.2, z=2.3, bevel=0.5, mat=M['card'])
        for sx in (-1, 1):
            cylinder(f'mil{i}{sx}', 0.9, 1.6, x=cx + sx * (ww / 2 - 0.9), y=0, z=2.2, mat=M['brass_dark'])
        if i < len(wins) - 1:
            box(f'ara{i}', g, h - 2 * b, 4.4, x=x + ww + g / 2, bevel=0.6, mat=M['brass'])
        x += ww + g
    return w, h


def part_bank():
    w, h, n = BANK['w'], BANK['h'], BANK['slots']
    box('banka', w, h, 2.6, bevel=1.0, mat=M['brass'])
    pitch = (w - 10) / n
    for i in range(n):
        cx = -w / 2 + 5 + pitch * (i + 0.5)
        # Numara yeri üstte boş kalır (CSS yazar); oyuk alt üçte ikide.
        box(f'kanal{i}', 4.0, h * 0.62, 2.0, x=cx, y=-h * 0.12, z=1.2, bevel=0.8, mat=M['slot'])
    for sx in (-1, 1):
        screw(f'vida{sx}', sx * (w / 2 - 3.6), h / 2 - 4.2, 2.6, 1.3, M['brass_dark'])
    return w, h


def part_lever(down):
    """Kolun yalnız sapı ve topuzu (oyuk bankada): seçili kol aşağıda."""
    w, h = LEVER['w'], LEVER['h']
    travel = h * 0.62
    top = -h * 0.12 + travel / 2 - 3.5
    bottom = -h * 0.12 - travel / 2 + 3.5
    y = bottom if down else top
    pivot = -h * 0.12
    stem_len = abs(y - pivot) + 2
    stem = cylinder('sap', 1.3, stem_len, axis='Y', x=0, y=(y + pivot) / 2, z=5.0, mat=M['brass_dark'])
    stem.rotation_euler = (math.radians(90 + (14 if down else -14)), 0, 0)
    sphere('topuz', 4.2, x=0, y=y, z=7.0, mat=M['brass'], squash=0.8)
    return w, h


def part_switch(playing):
    w, h = SWITCH['w'], SWITCH['h']
    box('sallter-levha', w, h, 2.4, bevel=1.2, mat=M['brass'])
    box('sallter-kanal', 4.2, h * 0.46, 2.0, z=1.2, bevel=0.8, mat=M['slot'])
    # Simgeler kabartma: üstte iki duraklat çubuğu, altta oynat üçgeni.
    for sx in (-1, 1):
        box(f'durak{sx}', 2.1, 6.2, 1.0, x=sx * 2.2, y=h / 2 - 7.5, z=2.4, bevel=0.4, mat=M['brass_dark'])
    bpy.ops.mesh.primitive_cone_add(vertices=3, radius1=4.0, depth=1.0, location=(0.6, -h / 2 + 7.5, 2.9),
                                    rotation=(0, 0, math.radians(-90)))
    tri = bpy.context.object
    tri.scale = (1.0, 0.9, 1.0)
    tri.data.materials.append(M['brass_dark'])
    for sy in (-1, 1):
        screw(f'vida{sy}', 0, sy * (h / 2 - 3.2), 2.4, 1.1, M['brass_dark'])
    # Kol: oynarken aşağı (oynat simgesine) yatık.
    tip = -h * 0.16 if playing else h * 0.16
    stem = cylinder('kol', 1.5, abs(tip) + 2, axis='Y', y=tip / 2, z=5.5, mat=M['brass_dark'])
    stem.rotation_euler = (math.radians(90 + (16 if playing else -16)), 0, 0)
    sphere('kol-topuz', 4.6, y=tip, z=8.0, mat=M['brass'], squash=0.85)
    return w, h


def part_button(plus):
    d = BUTTON
    cylinder('gövde', d / 2 - 0.4, 3.0, mat=M['brass_dark'], bevel=0.6, verts=64)
    cylinder('kapak', d / 2 - 2.2, 2.4, z=2.6, mat=M['brass'], bevel=1.4, verts=64)
    # Tırtıl: kenarda ince dişler.
    for k in range(40):
        a = k / 40 * math.tau
        r = d / 2 - 0.9
        t = box(f'dis{k}', 0.7, 1.6, 2.6, x=r * math.cos(a), y=r * math.sin(a), mat=M['brass'])
        t.rotation_euler = (0, 0, a)
    plus_minus('isaret', 5.0, d * 0.42, M['enamel'], plus=plus)
    return d, d


def part_rod():
    w, h, cap = ROD['w'], ROD['h'], ROD['cap']
    cylinder('cubuk', 3.4, w - cap * 1.4, axis='X', z=6, mat=M['brass'])
    for sx in (-1, 1):
        x = sx * (w / 2 - cap / 2)
        cylinder(f'bilezik{sx}', 4.6, 3.0, axis='X', x=x - sx * 7, z=6, mat=M['brass_dark'], bevel=0.6)
        sphere(f'topuz{sx}', 6.2, x=x + sx * 2, z=6, mat=M['brass'], squash=0.9)
        bpy.ops.mesh.primitive_cone_add(vertices=32, radius1=3.2, depth=8.0, location=(x + sx * 10.5, 0, 6),
                                        rotation=(0, sx * math.pi / 2, 0))
        bpy.context.object.data.materials.append(M['brass'])
        bpy.ops.object.shade_smooth()
    return w, h


def part_clamp():
    w, h = CLAMP['w'], CLAMP['h']
    box('kelepce', w, h, 3.0, bevel=1.4, mat=M['brass'])
    box('kelepce-kus', w + 1.2, 4.0, 4.0, y=h / 2 - 5, bevel=1.0, mat=M['brass_dark'])
    screw('vida', 0, -h / 2 + 6, 3.0, 2.0, M['brass_dark'])
    return w, h


PARTS = {
    'plate': (OUT_CLOCK, lambda: part_plate()),
    'counter': (OUT_CLOCK, lambda: part_counter()),
    'bank': (OUT_CLOCK, lambda: part_bank()),
    'lever-up': (OUT_CLOCK, lambda: part_lever(False)),
    'lever-down': (OUT_CLOCK, lambda: part_lever(True)),
    'switch-pause': (OUT_CLOCK, lambda: part_switch(False)),
    'switch-play': (OUT_CLOCK, lambda: part_switch(True)),
    'btn-plus': (OUT_CLOCK, lambda: part_button(True)),
    'btn-minus': (OUT_CLOCK, lambda: part_button(False)),
    'rod': (OUT_FLAG, lambda: part_rod()),
    'clamp': (OUT_FLAG, lambda: part_clamp()),
}

M = {}


def main():
    global M
    only = parse_only()
    for name, (out_dir, build) in PARTS.items():
        if only and name not in only:
            continue
        scene = reset()
        M = mats()
        w, h = build()
        camera(scene, w, h)
        lights(scene, w, h)
        os.makedirs(out_dir, exist_ok=True)
        path = os.path.join(out_dir, f'{name}.png')
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        log(name, f'{w}x{h} css', '->', os.path.relpath(path, ROOT))


main()
