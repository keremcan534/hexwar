"""Sosyalistler: dev bir çelikhanenin döküm holü, gece (Kerem 2026-11-29, konsept A).

Sağ ortada perçinli Bessemer konverteri devrilmiş, ağzından akkor çelik kepçeye dökülür;
çarpma yerinden kıvılcım fışkırır, turuncu aydınlanmış duman demir makas kirişli çatıya
yükselir. Soldaki yüksek pencerelerden soğuk ay ışığı dumanı yarar. Gezer köprü vincinin
kirişinden çekiç-başak amblemli kırmızı ipek sancaklar sarkar, alttan turuncuya boyanır.
Kepçenin yanında uzun çubuklu işçiler, akkora karşı siluet. Önde solda karanlık çelik dikme
ve sarkan zincirler (odak dışı).

Döngü: kıvılcımlar balistik yollarla ve periyodik doğumla (N karede tekrar eder), akış ve
duman dokusu kayar (erime dikişi örter), sancaklar döngülü bez, kamera yavaş yana kayar.

    blender -b -P scripts/art/ideology/steelworks.py -- --out .shots/ideology/steelworks/prev \
        --res 960 540 --samples 48 --still 0
"""
import math
import os
import sys

import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit  # noqa: E402

OPT = kit.args({'out': os.path.join(kit.ROOT, '.shots', 'ideology', 'steelworks', 'anim'), 'samples': 128})
PERIOD = 240
FADE = 24
rng = kit.seeded(1920)
TEX = os.path.join(kit.ROOT, 'assets', 'incoming', 'ideoloji')
pi = math.pi
FPS = kit.FPS

HALL_X0, HALL_X1 = -16.0, 22.0
HALL_Y0, HALL_Y1 = -12.0, 60.0
ROOF_Z = 20.0
CONV = Vector((7.5, 20.0, 0.0))     # konverter pedestallarının ortası (taban)
TRUNNION_Z = 6.2
TILT = math.radians(112)            # dikeyden devrilme (ağız -x'e, aşağı)
# Tezgâh z ekseninde döner: ağız kameradan öteye bakar, gövde yandan görünür (ilk denemede
# ağız kameraya bakıyordu ve konverter ışıyan pembe bir yumurta gibi okunuyordu).
STAND_YAW = math.radians(-10)  # -38: ön pedestal akışı örtüyordu
LADLE = Vector((2.2, 19.0, 0.0))


# ------------------------------------------------------------------ malzeme ---

def materials():
    m = {}
    m['floor'] = floor_material()
    m['iron'] = kit.iron('demir', base=(0.035, 0.033, 0.031), rough=(0.45, 0.8))
    kit.color_variation(m['iron'], (0.035, 0.033, 0.031), spread=0.45, scale=4.0)
    m['steel'] = kit.iron('çelik-kiriş', base=(0.05, 0.048, 0.045), rough=(0.5, 0.85))
    m['rust'] = kit.material('pas', base=(0.12, 0.06, 0.035), rough=0.85)
    kit.color_variation(m['rust'], (0.12, 0.06, 0.035), spread=0.4, scale=5.0)
    m['brick'] = brick_material()
    m['glass'] = kit.material('kirli-cam', base=(0.55, 0.6, 0.62), rough=0.45, transmission=1.0, ior=1.45)
    m['cloth_dark'] = kit.material('işçi', base=(0.015, 0.014, 0.013), rough=0.95)
    m['molten'] = molten_material()
    m['hot_rim'] = hot_rim_material()
    m['spark'] = kit.emission('kıvılcım', (1.0, 0.55, 0.16), 120.0)
    m['slag'] = slag_material()
    return m


def floor_material():
    """Döküm holü zemini: kararmış dökme demir levhalar ve toz; yağlı yerlerde hafif parlak."""
    mat = bpy.data.materials.new('zemin')
    mat.use_nodes = True
    nt = mat.node_tree
    p = kit.principled(mat)
    tc = kit.node(nt, 'ShaderNodeTexCoord')
    brick = kit.node(nt, 'ShaderNodeTexBrick')
    brick.offset = 0.0
    brick.inputs['Scale'].default_value = 1.0 / 1.5
    brick.inputs['Mortar Size'].default_value = 0.01
    brick.inputs['Brick Width'].default_value = 1.0
    brick.inputs['Row Height'].default_value = 1.0
    brick.inputs['Color1'].default_value = (0.028, 0.026, 0.024, 1)
    brick.inputs['Color2'].default_value = (0.05, 0.045, 0.04, 1)
    brick.inputs['Mortar'].default_value = (0.01, 0.01, 0.01, 1)
    kit.link(nt, tc.outputs['Object'], brick.inputs['Vector'])
    kit.link(nt, brick.outputs['Color'], p.inputs['Base Color'])
    oil = kit.node(nt, 'ShaderNodeTexNoise')
    oil.inputs['Scale'].default_value = 0.4
    oil.inputs['Detail'].default_value = 6.0
    kit.link(nt, tc.outputs['Object'], oil.inputs['Vector'])
    kit.link(nt, kit.map_range(nt, oil.outputs['Fac'], 0.4, 0.65, 0.25, 0.85), p.inputs['Roughness'])
    kit.pin(p, 'Metallic', 0.45)
    kit.bump(mat, scale=30.0, strength=0.25, distance=0.01)
    return mat


def brick_material():
    mat = bpy.data.materials.new('tuğla')
    mat.use_nodes = True
    nt = mat.node_tree
    p = kit.principled(mat)
    tc = kit.node(nt, 'ShaderNodeTexCoord')
    sep = kit.node(nt, 'ShaderNodeSeparateXYZ')
    kit.link(nt, tc.outputs['Object'], sep.inputs['Vector'])
    add = kit.node(nt, 'ShaderNodeMath', operation='ADD')
    kit.link(nt, sep.outputs['X'], add.inputs[0])
    kit.link(nt, sep.outputs['Y'], add.inputs[1])
    comb = kit.node(nt, 'ShaderNodeCombineXYZ')
    kit.link(nt, add.outputs[0], comb.inputs['X'])
    kit.link(nt, sep.outputs['Z'], comb.inputs['Y'])
    brick = kit.node(nt, 'ShaderNodeTexBrick')
    brick.inputs['Scale'].default_value = 1.0
    brick.inputs['Brick Width'].default_value = 0.24
    brick.inputs['Row Height'].default_value = 0.08
    brick.inputs['Mortar Size'].default_value = 0.008
    brick.inputs['Color1'].default_value = (0.09, 0.035, 0.022, 1)
    brick.inputs['Color2'].default_value = (0.14, 0.055, 0.03, 1)
    brick.inputs['Mortar'].default_value = (0.05, 0.045, 0.04, 1)
    kit.link(nt, comb.outputs['Vector'], brick.inputs['Vector'])
    soot = kit.node(nt, 'ShaderNodeTexNoise')
    soot.inputs['Scale'].default_value = 0.3
    soot.inputs['Detail'].default_value = 6.0
    kit.link(nt, tc.outputs['Object'], soot.inputs['Vector'])
    mix = kit.node(nt, 'ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    kit.link(nt, brick.outputs['Color'], mix.inputs['A'])
    kit.link(nt, kit.map_range(nt, soot.outputs['Fac'], 0.3, 0.7, 0.2, 1.0), mix.inputs['Factor'])
    mix.inputs['B'].default_value = (0.25, 0.25, 0.25, 1)
    kit.link(nt, mix.outputs['Result'], p.inputs['Base Color'])
    kit.pin(p, 'Roughness', 0.9)
    return mat


def molten_material():
    """Akkor çelik: ışıyan, çekirdeği beyaz-sarı, kenarı turuncu; akış yönünde kayan gürültü
    (yüzeyde ince cüruf damarları)."""
    mat = bpy.data.materials.new('akkor')
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.remove(kit.principled(mat))
    tc = kit.node(nt, 'ShaderNodeTexCoord')
    mp = kit.node(nt, 'ShaderNodeMapping')
    kit.link(nt, tc.outputs['Object'], mp.inputs['Vector'])
    n = kit.node(nt, 'ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = 5.0
    n.inputs['Detail'].default_value = 8.0
    kit.link(nt, mp.outputs['Vector'], n.inputs['Vector'])
    ramp = kit.node(nt, 'ShaderNodeValToRGB')
    el = ramp.color_ramp.elements
    el[0].position = 0.3
    el[0].color = (1.0, 0.35, 0.05, 1)
    el[1].position = 0.62
    el[1].color = (1.0, 0.9, 0.62, 1)
    kit.link(nt, n.outputs['Fac'], ramp.inputs['Fac'])
    em = kit.node(nt, 'ShaderNodeEmission')
    em.inputs['Strength'].default_value = 60.0
    kit.link(nt, ramp.outputs['Color'], em.inputs['Color'])
    kit.link(nt, em.outputs[0], nt.nodes['Material Output'].inputs['Surface'])
    loc = mp.inputs['Location']
    for f in (0, PERIOD + FADE):
        loc.default_value = (0, 0, 0) if f == 0 else (0.0, 0.0, 3.0 * (PERIOD + FADE) / FPS)
        loc.keyframe_insert('default_value', frame=f)
    return mat


def hot_rim_material():
    """Konverter ağzının kızgın demiri: ağza yaklaştıkça (nesne z'si) koyu demirden kızıla."""
    mat = bpy.data.materials.new('kızgın-ağız')
    mat.use_nodes = True
    nt = mat.node_tree
    p = kit.principled(mat)
    kit.pin(p, 'Base Color', (0.04, 0.035, 0.03, 1))
    kit.pin(p, 'Roughness', 0.7)
    kit.pin(p, 'Metallic', 0.8)
    tc = kit.node(nt, 'ShaderNodeTexCoord')
    sep = kit.node(nt, 'ShaderNodeSeparateXYZ')
    kit.link(nt, tc.outputs['Object'], sep.inputs['Vector'])
    heat = kit.map_range(nt, sep.outputs['Z'], 6.95, 7.4, 0.0, 1.0)
    ramp = kit.node(nt, 'ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1)
    ramp.color_ramp.elements[1].position = 1.0
    ramp.color_ramp.elements[1].color = (1.0, 0.3, 0.05, 1)
    kit.link(nt, heat, ramp.inputs['Fac'])
    kit.pin(p, ['Emission Strength'], 4.0)
    kit.link(nt, ramp.outputs['Color'], p.inputs['Emission Color'])
    return mat


def slag_material():
    mat = kit.material('cüruf', base=(0.05, 0.03, 0.02), rough=0.9, emit=(1.0, 0.3, 0.05), emit_strength=0.0)
    nt = mat.node_tree
    p = kit.principled(mat)
    n = kit.noise_tex(nt, 6.0, 6.0)
    kit.link(nt, kit.map_range(nt, n.outputs['Fac'], 0.55, 0.7, 0.0, 12.0), p.inputs['Emission Strength'])
    return mat


def banner_material():
    return kit.flag_material('sancak-kırmızı', os.path.join(TEX, 'sancak-sosyalist-uzun.webp'),
                             translucency=0.22, sheen=0.6, alpha=True)


# ---------------------------------------------------------------- yapı ---

def i_beam(name, length, h, w, mat, axis='Z', loc=(0, 0, 0)):
    """I kesitli kiriş/dikme: iki başlık + gövde (tek nesne)."""
    t = 0.04
    if axis == 'Z':
        parts = [((w, t, length), (0, -h / 2 + t / 2, length / 2)), ((w, t, length), (0, h / 2 - t / 2, length / 2)),
                 ((t, h, length), (0, 0, length / 2))]
    elif axis == 'Y':
        parts = [((w, length, t), (0, length / 2, -h / 2 + t / 2)), ((w, length, t), (0, length / 2, h / 2 - t / 2)),
                 ((t, length, h), (0, length / 2, 0))]
    else:
        parts = [((length, w, t), (length / 2, 0, -h / 2 + t / 2)), ((length, w, t), (length / 2, 0, h / 2 - t / 2)),
                 ((length, t, h), (length / 2, 0, 0))]
    o = kit.joined_boxes(name, [(s, c, 0) for (s, c) in parts], [mat])
    o.location = loc
    return o


def lattice(name, a, b, depth, mat, panels=8, bar=0.06):
    """İki nokta arasında kafes kiriş (üst/alt başlık + çapraz çubuklar), düşey düzlemde."""
    a, b = Vector(a), Vector(b)
    up = Vector((0, 0, depth))
    kit.tube(name, [a, b], bar, mat, smooth=False, resolution=1)
    kit.tube(name, [a + up, b + up], bar, mat, smooth=False, resolution=1)
    for k in range(panels + 1):
        p = a.lerp(b, k / panels)
        kit.tube(name, [p, p + up], bar * 0.7, mat, smooth=False, resolution=1)
        if k < panels:
            q = a.lerp(b, (k + 1) / panels)
            kit.tube(name, [p, q + up] if k % 2 == 0 else [p + up, q], bar * 0.6, mat, smooth=False, resolution=1)


def hall(m):
    # Zemin.
    kit.box('zemin', (HALL_X1 - HALL_X0 + 10, HALL_Y1 - HALL_Y0 + 10, 0.2),
            ((HALL_X0 + HALL_X1) / 2, (HALL_Y0 + HALL_Y1) / 2, -0.1), m['floor'])
    # Raylar: kepçe arabasının yolu (y boyunca).
    for x in (LADLE.x - 0.75, LADLE.x + 0.75):
        kit.box('ray', (0.08, 70.0, 0.12), (x, 20.0, 0.06), m['steel'])
    for x in (-6.0, -4.5):
        kit.box('ray', (0.08, 70.0, 0.12), (x, 20.0, 0.06), m['steel'])
    # Duvarlar: tuğla; solda yüksek kemerli pencereler (ay ışığı).
    kit.box('sol-duvar', (0.8, HALL_Y1 - HALL_Y0, ROOF_Z), (HALL_X0 - 0.4, (HALL_Y0 + HALL_Y1) / 2, ROOF_Z / 2), m['brick'])
    kit.box('sağ-duvar', (0.8, HALL_Y1 - HALL_Y0, ROOF_Z), (HALL_X1 + 0.4, (HALL_Y0 + HALL_Y1) / 2, ROOF_Z / 2), m['brick'])
    kit.box('arka-duvar', (HALL_X1 - HALL_X0 + 2, 0.8, ROOF_Z), ((HALL_X0 + HALL_X1) / 2, HALL_Y1 + 0.4, ROOF_Z / 2), m['brick'])
    left = bpy.data.objects['sol-duvar']
    for y in (14.0, 24.0, 34.0, 44.0):
        cut = kit.box('pencere-oyuk', (3.0, 3.4, 7.0), (HALL_X0 - 0.4, y, 12.0))
        arc = kit.cylinder('pencere-kemer', 1.7, 3.0, (HALL_X0 - 0.4, y, 15.5), None, verts=32, rot=(0, pi / 2, 0), smooth=False)
        for c in (cut, arc):
            mod = left.modifiers.new('pencere', 'BOOLEAN')
            mod.object = c
            mod.operation = 'DIFFERENCE'
            c.hide_render = True
            c.hide_viewport = True
        g = kit.box('cam', (0.03, 3.4, 10.5), (HALL_X0 - 0.2, y, 13.0), m['glass'])
        g.visible_shadow = False
        for dz in (9.5, 11.5, 13.5, 15.5):
            kit.box('kayıt', (0.06, 3.4, 0.06), (HALL_X0 - 0.15, y, dz), m['iron'])
        for dy in (-0.85, 0.0, 0.85):
            kit.box('kayıt', (0.06, 0.06, 8.6), (HALL_X0 - 0.15, y + dy, 12.8), m['iron'])
    # Dikmeler ve vinç yolu kirişleri.
    for y in range(-8, 61, 8):
        for x in (HALL_X0 + 1.2, HALL_X1 - 1.2):
            i_beam('dikme', 15.0, 0.6, 0.45, m['steel'], 'Z', (x, y, 0.0))
        lattice('makas', (HALL_X0, y, 15.0), (HALL_X1, y, 15.0), 2.2, m['steel'], panels=14)
        # Çatı makasının üst sırtı (üçgen): iki eğik çubuk.
        kit.tube('makas-sırt', [(HALL_X0, y, 17.2), ((HALL_X0 + HALL_X1) / 2, y, ROOF_Z - 0.6), (HALL_X1, y, 17.2)], 0.08, m['steel'], smooth=False)
    for x in (HALL_X0 + 1.2, HALL_X1 - 1.2):
        i_beam('vinç-yolu', HALL_Y1 - HALL_Y0, 0.9, 0.5, m['steel'], 'Y', (x, HALL_Y0, 13.0))
    # Çatı (oluklu sac) ve sırt pencereleri.
    for side in (-1, 1):
        roof = kit.box('çatı', (20.0, HALL_Y1 - HALL_Y0, 0.15), ((HALL_X0 + HALL_X1) / 2 + side * 9.5, (HALL_Y0 + HALL_Y1) / 2, ROOF_Z - 1.4),
                       m['iron'], rot=(0, side * math.radians(-17), 0))
    kit.box('tavan-kapak', (HALL_X1 - HALL_X0 + 4, HALL_Y1 - HALL_Y0 + 4, 0.3), ((HALL_X0 + HALL_X1) / 2, (HALL_Y0 + HALL_Y1) / 2, ROOF_Z + 0.5), m['iron'])


def crane(m):
    """Gezer köprü vinci: iki kutu kiriş, tekerlek arabası, zincirli kanca bloğu."""
    y = 15.5
    for dy in (-0.7, 0.7):
        kit.box('köprü', (HALL_X1 - HALL_X0 - 2.0, 0.5, 1.4), ((HALL_X0 + HALL_X1) / 2, y + dy, 14.2), m['rust'], bevel=0.02)
    kit.box('vinç-araba', (2.4, 2.2, 1.0), (-2.5, y, 15.4), m['iron'], bevel=0.03)
    # Kanca: zincir + blok + kanca (yarım torus).
    hook_x = -3.8
    chain(m, (hook_x, y, 14.9), 7.2)
    kit.box('kanca-blok', (0.7, 0.5, 1.0), (hook_x, y, 7.4), m['iron'], bevel=0.05)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.45, minor_radius=0.13, major_segments=32, minor_segments=12,
                                     location=(hook_x, y, 6.4), rotation=(pi / 2, 0, 0))
    hook = kit.active()
    bm = bmesh.new()
    bm.from_mesh(hook.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.y > 0.2], context='VERTS')
    bm.to_mesh(hook.data)
    bm.free()
    bpy.ops.object.shade_smooth()
    kit.assign(hook, m['iron'])


def chain(m, top, length, link=0.16):
    """Sarkan zincir: dönüşümlü halkalar."""
    n = int(length / (link * 0.85))
    proto = None
    for i in range(n):
        z = top[2] - i * link * 0.85
        bpy.ops.mesh.primitive_torus_add(major_radius=link * 0.5, minor_radius=link * 0.12, major_segments=16, minor_segments=6,
                                         location=(top[0], top[1], z), rotation=(0, pi / 2, (pi / 2) * (i % 2)))
        o = kit.active()
        o.scale = (1.0, 1.0, 1.0)
        kit.assign(o, m['iron'])


def converter(m):
    """Bessemer konverteri: armut gövde (perçin halkalı), muylu halkası, iki masif pedestal ve
    dişli; devrilmiş, ağzı kepçeye bakar. Ağız kenarı kızgın."""
    c = CONV
    # Gövde yerel koordinatta: taban z=0, ağız z≈7.4 (döndürmeden önce, pivot muylu yüksekliği).
    prof = [(0.0, 0.0), (1.4, 0.05), (2.3, 0.6), (2.75, 1.6), (2.85, 3.2), (2.8, 4.4), (2.4, 5.6), (1.6, 6.6), (1.1, 7.2),
            (1.15, 7.35), (0.9, 7.4)]
    body = kit.lathe('konverter', prof, (0, 0, 0), m['hot_rim'], steps=64, cap=False)
    sol = body.modifiers.new('kalınlık', 'SOLIDIFY')
    sol.thickness = 0.12
    parts = [body]
    # Perçinli kemer halkaları.
    for zz, rr in ((1.6, 2.78), (3.2, 2.88), (4.4, 2.83), (5.6, 2.43)):
        bpy.ops.mesh.primitive_torus_add(major_radius=rr, minor_radius=0.06, major_segments=64, minor_segments=6, location=(0, 0, zz))
        band = kit.active()
        kit.assign(band, m['iron'])
        parts.append(band)
        for k in range(40):
            a = 2 * pi * k / 40
            parts.append(kit.sphere('perçin', 0.045, ((rr + 0.04) * math.cos(a), (rr + 0.04) * math.sin(a), zz + 0.12), m['iron'], seg=8))
    # Muylu halkası ve muylular.
    bpy.ops.mesh.primitive_torus_add(major_radius=3.05, minor_radius=0.25, major_segments=64, minor_segments=10, location=(0, 0, 3.6))
    tr = kit.active()
    tr.scale = (1, 1, 1.6)
    kit.assign(tr, m['iron'])
    parts.append(tr)
    for side in (-1, 1):
        parts.append(kit.cylinder('muylu', 0.42, 1.4, (0, side * 3.6, 3.6), m['iron'], verts=24, rot=(pi / 2, 0, 0)))
    # İçi: ağızda görünen akkor.
    inner = kit.lathe('konverter-iç', [(0.0, 6.6), (1.0, 6.7), (0.95, 7.3), (0.0, 7.3)], (0, 0, 0), m['molten'], steps=32)
    parts.append(inner)
    stand = bpy.data.objects.new('konverter-tezgâh', None)
    bpy.context.collection.objects.link(stand)
    stand.location = (c.x, c.y, 0.0)
    stand.rotation_euler = (0, 0, STAND_YAW)
    piv = bpy.data.objects.new('konverter-pivot', None)
    bpy.context.collection.objects.link(piv)
    piv.parent = stand
    piv.location = (0, 0, TRUNNION_Z)
    for p in parts:
        p.parent = piv
        p.location = Vector(p.location) - Vector((0, 0, 3.6))
    piv.rotation_euler = (0, -TILT, 0)
    local = []
    for side in (-1, 1):
        local.append(kit.box('pedestal', (2.2, 1.6, TRUNNION_Z - 0.4), (0, side * 4.4, (TRUNNION_Z - 0.4) / 2), m['brick'], bevel=0.05))
        local.append(kit.box('yatak', (1.4, 1.2, 0.8), (0, side * 4.4, TRUNNION_Z - 0.2), m['iron'], bevel=0.04))
    local.append(kit.cylinder('dişli', 2.4, 0.35, (0, 5.4, TRUNNION_Z), m['iron'], verts=72, rot=(pi / 2, 0, 0)))
    for k in range(48):
        a = 2 * pi * k / 48
        local.append(kit.box('diş', (0.18, 0.36, 0.25), (2.5 * math.cos(a), 5.4, TRUNNION_Z + 2.5 * math.sin(a)), m['iron'],
                             rot=(0, -a, 0)))
    for k in range(6):
        a = 2 * pi * k / 6
        local.append(kit.box('dişli-kol', (2.2, 0.2, 0.25), (1.1 * math.cos(a), 5.4, TRUNNION_Z + 1.1 * math.sin(a)), m['iron'],
                             rot=(0, -a, 0)))
    for o in local:
        o.parent = stand
    bpy.context.view_layer.update()
    return piv, inner


def mouth_point(piv):
    """Konverter ağzının dünya konumu ve döküm yönü (ağız ekseni)."""
    mw = piv.matrix_world
    tip = mw @ Vector((0, 0, 7.4 - 3.6))
    axis = (mw.to_3x3() @ Vector((0, 0, 1))).normalized()
    return tip, axis


def pour(m, piv):
    """Akkor akış: ağızdan çıkıp yerçekimiyle kepçeye eğilen kalın şerit (boru); çarpma
    yerinde parlak sıçrama küresi ve güçlü ışık."""
    tip, axis = mouth_point(piv)
    v0 = axis * 2.2
    pts = []
    t = 0.0
    while True:
        p = tip + v0 * t + Vector((0, 0, -0.5 * 9.81 * t * t))
        pts.append(p)
        if p.z < 2.0 or t > 2.0:
            break
        t += 0.04
    end = pts[-1]
    stream = kit.tube('akış', pts, 0.32, m['molten'], smooth=True, resolution=6)
    stream.data.bevel_depth = 0.32
    stream.visible_shadow = False
    kit.sphere('sıçrama', 0.55, (end.x, end.y, end.z + 0.1), m['molten'], seg=24).scale = (1.4, 1.4, 0.5)
    kit.light('ağız-ışığı', 'POINT', tuple(tip + axis * 0.8), 5000.0, color=(1.0, 0.5, 0.16), size=1.0)
    kit.light('döküm-ışığı', 'POINT', (end.x, end.y, 3.9), 9000.0, color=(1.0, 0.48, 0.14), size=1.4)
    return tip, end


def ladle(m, end):
    """Kepçe: ray arabasında koni biçimli kova, içi akkor çelik ve kabuklu cüruf."""
    x, y = end.x, end.y
    kit.box('araba', (3.2, 4.2, 0.6), (x, y, 0.7), m['iron'], bevel=0.04)
    for dx in (-0.75, 0.75):
        for dy in (-1.4, 1.4):
            kit.cylinder('araba-teker', 0.42, 0.18, (x + dx, y + dy, 0.42), m['iron'], verts=24, rot=(0, pi / 2, 0))
    kit.lathe('kepçe', [(0.0, 0.0), (1.4, 0.0), (1.55, 0.3), (1.9, 2.2), (2.05, 2.3), (2.05, 2.45), (0.0, 2.45)],
              (x, y, 1.0), m['iron'], steps=48)
    bpy.ops.mesh.primitive_circle_add(vertices=48, radius=1.9, fill_type='NGON', location=(x, y, 3.42))
    surf = kit.active()
    kit.assign(surf, m['slag'])
    bpy.ops.mesh.primitive_circle_add(vertices=48, radius=1.2, fill_type='NGON', location=(x + 0.3, y - 0.1, 3.44))
    kit.assign(kit.active(), m['molten'])
    for side in (-1, 1):
        kit.box('kepçe-kulak', (0.3, 0.5, 0.8), (x + side * 2.15, y, 3.0), m['iron'], bevel=0.03)


# ------------------------------------------------------------- kıvılcımlar ---

class Sparks:
    """Kıvılcımlar: her biri balistik bir yol; doğum anı döngü periyodunda tekrar eder, böylece
    N karede kendine döner. Hareket bulanıklığı yerine hız yönünde uzatılmış ince çubuk."""

    def __init__(self, m, origin, count=360, speed=(4.0, 11.0), life=(0.4, 1.4), up=0.9, spread=0.9):
        self.items = []
        me = bpy.data.meshes.new('kıvılcım')
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.5, radius2=0.5, depth=1.0)
        bm.to_mesh(me)
        bm.free()
        me.materials.append(m['spark'])
        for i in range(count):
            o = bpy.data.objects.new('kıvılcım', me)
            bpy.context.collection.objects.link(o)
            o.visible_shadow = False
            az = rng.uniform(0, 2 * pi)
            el = rng.uniform(math.radians(15), math.radians(80)) if rng.random() < up else rng.uniform(-0.2, 0.4)
            sp = rng.uniform(*speed)
            v = Vector((math.cos(az) * math.cos(el) * spread, math.sin(az) * math.cos(el) * spread, math.sin(el))) * sp
            self.items.append((o, Vector(origin) + Vector((rng.uniform(-0.4, 0.4), rng.uniform(-0.4, 0.4), 0)), v,
                               rng.uniform(0, PERIOD), rng.uniform(*life) * FPS, rng.uniform(0.022, 0.05)))

    def at(self, f):
        g = Vector((0, 0, -9.81))
        for (o, p0, v, born, life, r) in self.items:
            age = (f - born) % PERIOD
            if age > life:
                o.scale = (0, 0, 0)
                continue
            t = age / FPS
            p = p0 + v * t + g * (0.5 * t * t)
            vel = v + g * t
            if p.z < 0.02:
                o.scale = (0, 0, 0)
                continue
            # Çubuk boyu ≈ 1/48 sn'lik yol (yarım enstantane), söndükçe incelir.
            L = max(0.04, vel.length / FPS)
            fade = 1.0 - age / life
            o.location = p
            o.rotation_euler = vel.normalized().to_track_quat('Z', 'Y').to_euler()
            o.scale = (r * (0.4 + 0.6 * fade), r * (0.4 + 0.6 * fade), L)


# -------------------------------------------------------------------- duman ---

def smoke(end):
    """Duman sütunu: dökümden çatıya yükselen yoğunluk; gürültü yukarı akar (yükselme), yarıçapa
    ve yüksekliğe göre söner. Ayrıca bütün holde ince is pusu (ay huzmeleri için)."""
    vol = bpy.data.materials.new('duman')
    vol.use_nodes = True
    vt = vol.node_tree
    vt.nodes.remove(kit.principled(vol))
    pv = kit.node(vt, 'ShaderNodeVolumePrincipled')
    pv.inputs['Color'].default_value = (0.42, 0.38, 0.35, 1)
    pv.inputs['Anisotropy'].default_value = 0.3
    tc = kit.node(vt, 'ShaderNodeTexCoord')
    mp = kit.node(vt, 'ShaderNodeMapping')
    kit.link(vt, tc.outputs['Object'], mp.inputs['Vector'])
    n = kit.node(vt, 'ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = 0.22
    n.inputs['Detail'].default_value = 8.0
    n.inputs['Roughness'].default_value = 0.68
    kit.link(vt, mp.outputs['Vector'], n.inputs['Vector'])
    # Sert kenarlı topaklar: yumuşak eşikte duman düzgün bir parıltı gibi okunuyordu.
    billow = kit.map_range(vt, n.outputs['Fac'], 0.5, 0.57, 0.0, 1.0)
    # Biçim: yumuşak elipsoit maske (küresel gradyan). İlk yazılan yarıçap sönümü yoğunluğu
    # her yerde sıfırlıyordu (duman hiç görünmüyordu); gradyan dokusu sağlam bir çözüm.
    # Üretilmiş koordinat kutuyu 0..1 sarar: (g - 0.5) * 2 merkezde 0, kenarda ±1. Nesne
    # koordinatı burada merkezli çıkmadı (maske her yerde sıfırdı).
    msk_map = kit.node(vt, 'ShaderNodeMapping')
    msk_map.inputs['Scale'].default_value = (2.0, 2.0, 2.0)
    msk_map.inputs['Location'].default_value = (-1.0, -1.0, -1.0)
    kit.link(vt, tc.outputs['Generated'], msk_map.inputs['Vector'])
    grad = kit.node(vt, 'ShaderNodeTexGradient')
    grad.gradient_type = 'SPHERICAL'
    kit.link(vt, msk_map.outputs['Vector'], grad.inputs['Vector'])
    fall = kit.map_range(vt, grad.outputs['Fac'], 0.0, 0.6, 0.0, 1.0)
    d = kit.node(vt, 'ShaderNodeMath', operation='MULTIPLY')
    kit.link(vt, billow, d.inputs[0])
    kit.link(vt, fall, d.inputs[1])
    d2 = kit.node(vt, 'ShaderNodeMath', operation='MULTIPLY')
    kit.link(vt, d.outputs[0], d2.inputs[0])
    d2.inputs[1].default_value = 1.6
    kit.link(vt, d2.outputs[0], pv.inputs['Density'])
    kit.link(vt, pv.outputs['Volume'], vt.nodes['Material Output'].inputs['Volume'])
    box = kit.box('duman', (14.0, 12.0, 18.0), (end.x + 1.5, end.y + 1.0, 10.5), vol)
    box.visible_shadow = False
    # Dumanın içinden alttan vuran akkor (bulutların alt yüzü turuncu yansın).
    kit.light('duman-ışığı', 'POINT', (end.x + 0.8, end.y + 0.5, 6.5), 4000.0, color=(1.0, 0.45, 0.13), size=2.0)
    loc = mp.inputs['Location']
    # Gürültü aşağı kayar: duman yükselir (2 m/sn), hafif sağa sürüklenir.
    for f in (0, PERIOD + FADE):
        sec = 0 if f == 0 else (PERIOD + FADE) / FPS
        loc.default_value = (-0.15 * sec, 0.0, -2.0 * sec)
        loc.keyframe_insert('default_value', frame=f)
    # Hol pusu.
    haze = kit.volume_material('is-pusu', density=0.0045, color=(0.7, 0.72, 0.78), anisotropy=0.55, noise=(0.08, 2.0))
    hb = kit.box('pus', (HALL_X1 - HALL_X0 - 1, HALL_Y1 - HALL_Y0 - 1, ROOF_Z - 2), ((HALL_X0 + HALL_X1) / 2, (HALL_Y0 + HALL_Y1) / 2, (ROOF_Z - 2) / 2), haze)
    hb.visible_shadow = False
    bpy.context.scene.cycles.volume_step_rate = 5.0


# ----------------------------------------------------------------- sancak ---

BANNER = {'kind': 'hang', 'cols': 22, 'rows': 54, 'w': 2.4, 'h': 5.6, 'settle': 140, 'capture': 560,
          'seed': 41, 'quality': 8, 'mass': 0.3, 'tension': 25.0, 'compression': 6.0, 'shear': 8.0,
          'bending': 2.0, 'air': 2.5, 'gravity': 1.0, 'wind': 14.0, 'gust': 0.7, 'yaw': 15.0, 'swing': 25.0,
          'turb': 30.0, 'turb_size': 0.9, 'turb_speed': 0.8, 'gather': 0.88, 'pleats': 5, 'pleat_depth': 0.026}


def banners(m, mat, raw):
    loop = kit.make_loop(raw, PERIOD, fade=36)
    actors = []
    W = BANNER['w']
    for i, x in enumerate((-0.5, 5.5)):  # 12.5: sağ üst köşedeki seçicinin altına düşüyordu
        y = 15.5 - 0.95
        c = kit.Cloth(f'sancak-{i}', loop, BANNER, mat, (x - W / 2, y, 13.45), offset=(i * 97) % PERIOD,
                      mirror=bool(i % 2), subsurf=2, thickness=0.004)
        actors.append(c)
        kit.cylinder('sancak-çubuk', 0.04, W + 0.3, (x, y, 13.5), m['iron'], verts=12, rot=(0, pi / 2, 0))
    return actors


# ------------------------------------------------------------------ işçiler ---

def workers(m, end):
    def figure(loc, rot, lean=0.0, rod=True):
        parts = [
            kit.box('gövde', (0.42, 0.28, 0.7), (0, 0, 1.15), m['cloth_dark']),
            kit.box('bacak', (0.15, 0.17, 0.82), (-0.11, 0, 0.41), m['cloth_dark']),
            kit.box('bacak', (0.15, 0.17, 0.82), (0.11, 0.06, 0.41), m['cloth_dark']),
            kit.sphere('baş', 0.12, (0, 0, 1.66), m['cloth_dark'], seg=12),
            kit.cylinder('kasket', 0.14, 0.06, (0, -0.02, 1.76), m['cloth_dark'], verts=12),
            kit.box('kol', (0.1, 0.5, 0.12), (0.2, -0.25, 1.25), m['cloth_dark']),
        ]
        if rod:
            r = kit.cylinder('çubuk', 0.025, 3.4, (0.25, -1.5, 1.0), m['iron'], verts=6, rot=(math.radians(70), 0, 0))
            parts.append(r)
        piv = bpy.data.objects.new('işçi', None)
        bpy.context.collection.objects.link(piv)
        piv.location = loc
        piv.rotation_euler = (lean, 0, rot)
        for p in parts:
            p.parent = piv
    figure((end.x - 4.2, end.y - 2.5, 0.0), math.radians(-60), lean=0.12)
    figure((end.x - 3.0, end.y + 3.0, 0.0), math.radians(-110), lean=0.08)
    figure((end.x + 6.5, end.y + 9.0, 0.0), math.radians(150), rod=False)
    figure((end.x - 9.0, end.y + 14.0, 0.0), math.radians(20), rod=False)


def foreground(m):
    """Ön sol: karanlık çelik dikme ve iki sarkan zincir (odak dışı)."""
    # Kadrajın sol kenarında (ilk denemede tam ortaya düşmüştü).
    i_beam('ön-dikme', 16.0, 0.7, 0.5, m['steel'], 'Z', (-6.5, -2.5, 0.0))
    chain(m, (-5.55, -1.6, 9.0), 7.6, link=0.13)
    chain(m, (-5.9, -0.9, 9.0), 6.4, link=0.13)


# ------------------------------------------------------------------ ışık ---

MOON_DIR = Vector((0.75, -0.25, -0.6)).normalized()


def lights():
    sc = bpy.context.scene
    nt = sc.world.node_tree
    bg = nt.nodes['Background']
    bg.inputs['Color'].default_value = (0.02, 0.025, 0.04, 1)
    bg.inputs['Strength'].default_value = 1.0
    moon = kit.light('ay', 'SUN', (0, 0, 40), 6.0, color=(0.55, 0.66, 1.0), size=math.radians(0.8))
    moon.rotation_euler = MOON_DIR.to_track_quat('-Z', 'Y').to_euler()
    # Uzak fırınların loş turuncusu (arka plan derinliği).
    kit.light('uzak-fırın', 'AREA', (-6.0, 50.0, 3.0), 800.0, color=(1.0, 0.42, 0.12), size=6.0)


# ------------------------------------------------------------------ kamera ---

def camera():
    cam = kit.camera(lens=28, fstop=2.8, focus=20.0, clip=(0.05, 300))
    base = Vector((-5.2, -6.5, 1.55))
    tgt = Vector((1.2, 22.0, 6.2))

    def pos(u):
        # Ön dikme kameraya 4 m: 0.9 m'lik yan kayma onu kadrajdan çıkarıyordu (döngü ortasında
        # sol duvar ve pencereler menünün altına giriyordu).
        return base + Vector((kit.drift(u, 0.3) - 0.15, kit.drift(u, 0.35), kit.drift(u, 0.05)))

    def target(u):
        return tgt + Vector((kit.drift(u, 0.4) - 0.2, 0, 0))

    kit.orbit_camera(cam, PERIOD, range(0, PERIOD + FADE), pos, target)


def main():
    sc = kit.setup(OPT, exposure=0.0, bounces=(8, 3, 3, 6, 0))
    raw = kit.simulate_cloth(BANNER)
    m = materials()
    hall(m)
    crane(m)
    piv, inner = converter(m)
    tip, end = pour(m, piv)
    ladle(m, end)
    sparks = [Sparks(m, Vector((end.x, end.y, 3.5)), count=600),
              Sparks(m, tip, count=120, speed=(2.0, 6.0), life=(0.3, 0.9), up=0.6)]
    smoke(end)
    actors = banners(m, banner_material(), raw)
    # workers(m, end): tam çözünürlükte kutu adamlar gibi duruyordu (yapay görüntü); konsepte
    # rağmen insansız: duman, kıvılcım ve döküm sahneyi taşıyor.
    foreground(m)
    lights()
    camera()
    sc.frame_start, sc.frame_end = 0, PERIOD + FADE - 1

    def per_frame(f):
        for a in actors + sparks:
            a.at(f)

    kit.render(sc, OPT, PERIOD, FADE, per_frame)


main()
