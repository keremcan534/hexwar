"""Milliyetçiler: büyük bir yıldız kalenin iç avlusu, şafak, yoğun yer sisi (Kerem 2026-11-29, konsept A).

Ön solda ilk topun tekerleği (odak dışı); toplar uzun bir çapraz sırayla kalenin dev kapısına
uzanır. Kale duvarı solda gölgede yükselir; duvar boyunca uzun direklerde kartal-kılıç amblemli
koyu kırmızı ipek bayraklar rüzgârda ağır ağır dalgalanır. Kapının iki yanında demir
mangallarda ateş yanar, ışığı sise dağılır; kapının önünde sisin içinde erimiş asker safları.
Gökte şafağın sıcak yarığı, üstte ağır kurşuni bulut.

Kadraj kuralı: sol üçlü gölgedeki kale duvarı ve ön tekerlek; en sıcak ışık (mangallar, kapı)
sağ ortada; sağ üst köşe kurşuni bulut.

Hareket: kamera topların yanından yavaşça yana kayar (gerçek döngü), bayraklar dalgalanır, sis
akar, ateşler titrer.

    blender -b -P scripts/art/ideology/fortress.py -- --out .shots/ideology/fortress/prev \
        --res 960 540 --samples 48 --still 0
"""
import math
import os
import sys

import bpy
import bmesh
from mathutils import Vector, Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit  # noqa: E402

OPT = kit.args({'out': os.path.join(kit.ROOT, '.shots', 'ideology', 'fortress', 'anim'), 'samples': 128})
PERIOD = 240
FADE = 24
rng = kit.seeded(1913)
TEX = os.path.join(kit.ROOT, 'assets', 'incoming', 'ideoloji')
pi = math.pi

# Yerleşim (metre): kamera başlangıçta, bakış +y. Topların sırası solda yakından uzağa,
# hafif sağa kayarak kapıya gider.
LINE_O = Vector((-2.6, 3.0, 0.0))
LINE_D = Vector((0.16, 1.0, 0.0)).normalized()
GUNS = 7     # kapının önü boş kalsın: askerler geçidin ışığına siluet düşsün
GUN_STEP = 7.5
GATE = Vector((9.0, 82.0, 0.0))
WALL_X = -7.5            # sol duvarın dibi (y = 0'da); duvar da çizgiye paralel kayar


def wall_x(y):
    return WALL_X + LINE_D.x / LINE_D.y * y


# ------------------------------------------------------------------ malzeme ---

def materials():
    m = {}
    m['stone'] = masonry('duvar-taşı', (0.16, 0.15, 0.14), block=(2.2, 0.85))
    m['stone_gate'] = masonry('kapı-taşı', (0.2, 0.185, 0.17), block=(1.0, 0.5))
    m['mud'] = mud_material()
    m['wood'] = kit.wood('tekerlek-ahşap', tint=(0.16, 0.1, 0.05), scale=8.0, rough=0.6, coat=0.05)
    m['steel'] = kit.iron('çelik', base=(0.075, 0.08, 0.075), rough=(0.4, 0.7))
    kit.color_variation(m['steel'], (0.075, 0.08, 0.075), spread=0.35, scale=6.0)
    m['iron'] = kit.iron('demir', base=(0.04, 0.038, 0.036))
    m['brass'] = kit.brass('pirinç')
    m['gold'] = kit.gold('yaldız')
    m['cloth_dark'] = kit.material('asker', base=(0.02, 0.022, 0.024), rough=0.9)
    m['ember'] = kit.emission('kor', (1.0, 0.42, 0.1), 30.0)
    return m


def masonry(name, base, block=(1.2, 0.55)):
    """Kesme taş duvar: sıra sıra blok (tuğla dokusu, büyük ölçek), derz koyu ve girintili,
    blok tonları ve aşınma düşük frekansta değişir."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    p = kit.principled(mat)
    tc = kit.node(nt, 'ShaderNodeTexCoord')
    # Duvar yüzü x-z ya da y-z düzleminde: nesne koordinatının iki ekseni (dikey z sabit).
    sep = kit.node(nt, 'ShaderNodeSeparateXYZ')
    kit.link(nt, tc.outputs['Object'], sep.inputs['Vector'])
    add = kit.node(nt, 'ShaderNodeMath', operation='ADD')
    kit.link(nt, sep.outputs['X'], add.inputs[0])
    kit.link(nt, sep.outputs['Y'], add.inputs[1])
    comb = kit.node(nt, 'ShaderNodeCombineXYZ')
    kit.link(nt, add.outputs[0], comb.inputs['X'])
    kit.link(nt, sep.outputs['Z'], comb.inputs['Y'])
    brick = kit.node(nt, 'ShaderNodeTexBrick')
    brick.offset = 0.5
    brick.inputs['Scale'].default_value = 1.0
    brick.inputs['Brick Width'].default_value = block[0]
    brick.inputs['Row Height'].default_value = block[1]
    brick.inputs['Mortar Size'].default_value = 0.025
    brick.inputs['Mortar Smooth'].default_value = 0.4
    brick.inputs['Bias'].default_value = 0.0
    brick.inputs['Color1'].default_value = (*[c * 0.75 for c in base], 1)
    brick.inputs['Color2'].default_value = (*[min(1, c * 1.2) for c in base], 1)
    brick.inputs['Mortar'].default_value = (*[c * 0.35 for c in base], 1)
    kit.link(nt, comb.outputs['Vector'], brick.inputs['Vector'])
    grime = kit.node(nt, 'ShaderNodeTexNoise')
    grime.inputs['Scale'].default_value = 0.35
    grime.inputs['Detail'].default_value = 8.0
    kit.link(nt, tc.outputs['Object'], grime.inputs['Vector'])
    mix = kit.node(nt, 'ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    kit.link(nt, brick.outputs['Color'], mix.inputs['A'])
    kit.link(nt, kit.map_range(nt, grime.outputs['Fac'], 0.3, 0.7, 0.55, 1.15), mix.inputs['Factor'])
    mix.inputs['B'].default_value = (0.6, 0.6, 0.62, 1)
    kit.link(nt, mix.outputs['Result'], p.inputs['Base Color'])
    kit.pin(p, 'Roughness', 0.86)
    chip = kit.node(nt, 'ShaderNodeTexNoise')
    chip.inputs['Scale'].default_value = 14.0
    chip.inputs['Detail'].default_value = 8.0
    kit.link(nt, tc.outputs['Object'], chip.inputs['Vector'])
    h = kit.node(nt, 'ShaderNodeMath', operation='MULTIPLY_ADD')
    kit.link(nt, chip.outputs['Fac'], h.inputs[0])
    h.inputs[1].default_value = 0.3
    inv = kit.node(nt, 'ShaderNodeMath', operation='SUBTRACT')
    inv.inputs[0].default_value = 1.0
    kit.link(nt, brick.outputs['Fac'], inv.inputs[1])
    kit.link(nt, inv.outputs[0], h.inputs[2])
    b = kit.node(nt, 'ShaderNodeBump')
    b.inputs['Strength'].default_value = 0.6
    b.inputs['Distance'].default_value = 0.03
    kit.link(nt, h.outputs[0], b.inputs['Height'])
    kit.link(nt, b.outputs['Normal'], p.inputs['Normal'])
    return mat


def mud_material():
    """Islak avlu çamuru: koyu toprak, gürültüyle dağılmış su birikintileri (cilalı ve koyu),
    ince taş ve iz kabartısı."""
    mat = bpy.data.materials.new('çamur')
    mat.use_nodes = True
    nt = mat.node_tree
    p = kit.principled(mat)
    tc = kit.node(nt, 'ShaderNodeTexCoord')
    n = kit.node(nt, 'ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = 0.22
    n.inputs['Detail'].default_value = 9.0
    n.inputs['Roughness'].default_value = 0.62
    kit.link(nt, tc.outputs['Object'], n.inputs['Vector'])
    wet = kit.map_range(nt, n.outputs['Fac'], 0.47, 0.52, 1.0, 0.0)   # 1 = birikinti
    col = kit.node(nt, 'ShaderNodeMix')
    col.data_type = 'RGBA'
    col.inputs['A'].default_value = (0.07, 0.055, 0.042, 1)
    col.inputs['B'].default_value = (0.02, 0.018, 0.016, 1)
    kit.link(nt, wet, col.inputs['Factor'])
    grain = kit.node(nt, 'ShaderNodeTexNoise')
    grain.inputs['Scale'].default_value = 6.0
    grain.inputs['Detail'].default_value = 10.0
    kit.link(nt, tc.outputs['Object'], grain.inputs['Vector'])
    tone = kit.node(nt, 'ShaderNodeMix')
    tone.data_type = 'RGBA'
    tone.blend_type = 'MULTIPLY'
    kit.link(nt, col.outputs['Result'], tone.inputs['A'])
    kit.link(nt, kit.map_range(nt, grain.outputs['Fac'], 0.3, 0.7, 0.75, 1.25), tone.inputs['Factor'])
    tone.inputs['B'].default_value = (1, 1, 1, 1)
    kit.link(nt, col.outputs['Result'], p.inputs['Base Color'])
    rough = kit.node(nt, 'ShaderNodeMath', operation='MULTIPLY_ADD')
    kit.link(nt, wet, rough.inputs[0])
    rough.inputs[1].default_value = -0.62
    rough.inputs[2].default_value = 0.68
    kit.link(nt, rough.outputs[0], p.inputs['Roughness'])
    hb = kit.node(nt, 'ShaderNodeMath', operation='MULTIPLY')
    kit.link(nt, grain.outputs['Fac'], hb.inputs[0])
    inv = kit.node(nt, 'ShaderNodeMath', operation='SUBTRACT')
    inv.inputs[0].default_value = 1.0
    kit.link(nt, wet, inv.inputs[1])
    kit.link(nt, inv.outputs[0], hb.inputs[1])
    b = kit.node(nt, 'ShaderNodeBump')
    b.inputs['Strength'].default_value = 0.5
    b.inputs['Distance'].default_value = 0.02
    kit.link(nt, hb.outputs[0], b.inputs['Height'])
    kit.link(nt, b.outputs['Normal'], p.inputs['Normal'])
    return mat


def flag_material():
    return kit.flag_material('bayrak-bordo', os.path.join(TEX, 'bayrak-milliyetci.webp'), translucency=0.25, sheen=0.5)


# --------------------------------------------------------------------- top ---

def wheel(m, name, r=0.66, spokes=12):
    """Ahşap top tekerleği: göbek, tahta parmaklar, ahşap kasnak, demir lastik. Tek nesne."""
    parts = []
    hub = kit.lathe(name + '-göbek', [(0.0, -0.14), (0.09, -0.14), (0.11, -0.08), (0.11, 0.08), (0.09, 0.14), (0.0, 0.14)],
                    (0, 0, 0), m['wood'], steps=24)
    hub.rotation_euler = (0, pi / 2, 0)
    parts.append(hub)
    cap = kit.cylinder(name + '-kapak', 0.06, 0.34, (0, 0, 0), m['iron'], verts=16, rot=(0, pi / 2, 0))
    parts.append(cap)
    for k in range(spokes):
        a = 2 * pi * k / spokes
        sp = kit.cylinder(name + '-parmak', 0.026, r - 0.12, (0, math.cos(a) * (r - 0.12) / 2 + 0.0, math.sin(a) * (r - 0.12) / 2),
                          m['wood'], verts=8, rot=(a - pi / 2, 0, 0))
        sp.scale = (1.0, 1.4, 1.0)
        parts.append(sp)
    bpy.ops.mesh.primitive_torus_add(major_radius=r - 0.06, minor_radius=0.05, major_segments=64, minor_segments=8,
                                     location=(0, 0, 0), rotation=(0, pi / 2, 0))
    fel = kit.active()
    fel.scale = (1.0, 1.0, 1.0)
    kit.assign(fel, m['wood'])
    parts.append(fel)
    tire = kit.lathe(name + '-lastik', [(r - 0.02, -0.05), (r, -0.05), (r, 0.05), (r - 0.02, 0.05)], (0, 0, 0), m['iron'],
                     steps=96, cap=False)
    tire.rotation_euler = (0, pi / 2, 0)
    parts.append(tire)
    return join(parts, name)


def join(objs, name):
    """Nesneleri tek ağda birleştirir (kopyalar ucuz olsun): dönüşümler uygulanır."""
    dg = bpy.context.evaluated_depsgraph_get()
    bm = bmesh.new()
    mats = []
    for o in objs:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), depsgraph=dg)
        me.transform(o.matrix_world)
        offset = len(mats)
        for mt in me.materials:
            mats.append(mt)
        for p in me.polygons:
            p.material_index += offset
        bm.from_mesh(me)
        bpy.data.meshes.remove(me)
    for o in objs:
        bpy.data.objects.remove(o)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    out = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(out)
    for mt in mats:
        out.data.materials.append(mt)
    return out


def field_gun(m):
    """1900'lerin sahra topu: iki ahşap tekerlek, aks, perçinli çelik kalkan, uzun namlu ve
    geri tepme silindiri, yere inen tek kollu kuyruk ve ucunda kürek. Önü +x (namlu)."""
    parts = []
    for side in (-1, 1):
        w = wheel(m, f'teker{side}')
        w.location = (0, side * 0.82, 0.66)
        w.rotation_euler = (0, 0, pi / 2)
        bpy.context.view_layer.update()
        parts.append(w)
    parts.append(kit.cylinder('aks', 0.05, 1.82, (0, 0, 0.66), m['iron'], verts=16, rot=(pi / 2, 0, 0)))
    # Kalkan: hafif geriye yatık levha, namlu için çentik; kenarda perçinler.
    outline = [(-0.85, 0.0), (0.85, 0.0), (0.85, 1.02), (0.58, 1.3), (-0.58, 1.3), (-0.85, 1.02)]
    sh = kit.mesh_object('kalkan', [(0.0, y_, z_) for (y_, z_) in outline], [tuple(range(len(outline)))], m['steel'], smooth=False)
    so = sh.modifiers.new('kalınlık', 'SOLIDIFY')
    so.thickness = 0.025
    bv = sh.modifiers.new('pah', 'BEVEL')
    bv.width = 0.006
    bv.segments = 2
    sh.location = (0.2, 0, 0.5)
    sh.rotation_euler = (0, math.radians(-12), 0)
    parts.append(sh)
    # Kenar sırtı tüpü levhayla birlikte dönmüyordu (havada tel çember gibi duruyordu): kaldırıldı.
    low = kit.box('kalkan-alt', (0.03, 1.4, 0.38), (0.24, 0, 0.42), m['steel'], bevel=0.008)
    low.rotation_euler = (0, math.radians(8), 0)
    parts.append(low)
    for k in range(9):
        for zz in (0.58, 1.38):
            parts.append(kit.sphere('perçin', 0.016, (0.16 + (zz - 1.0) * math.sin(math.radians(12)) - 0.01, -0.78 + k * 0.195, zz),
                                    m['steel'], seg=8))
    # Beşik ve geri tepme silindiri, namlu.
    parts.append(kit.cylinder('beşik', 0.11, 1.9, (0.3, 0, 1.0), m['steel'], verts=24, rot=(0, pi / 2, 0)))
    barrel = kit.lathe('namlu', [(0.0, 0), (0.13, 0), (0.13, 0.4), (0.11, 0.48), (0.1, 1.2), (0.085, 1.85), (0.1, 1.9),
                                 (0.1, 2.0), (0.05, 2.0), (0.05, 0.0)], (-0.45, 0, 1.16), m['steel'], steps=32)
    barrel.rotation_euler = (0, pi / 2, 0)
    parts.append(barrel)
    parts.append(kit.box('kama', (0.32, 0.26, 0.26), (-0.55, 0, 1.16), m['steel'], bevel=0.02))
    # Kuyruk: aksın arkasından yere inen kutu kiriş, ucunda kürek.
    tr = kit.box('kuyruk', (3.0, 0.26, 0.22), (-1.55, 0, 0.42), m['steel'], bevel=0.01)
    tr.rotation_euler = (0, math.radians(-9.5), 0)
    parts.append(tr)
    parts.append(kit.box('kürek', (0.08, 0.5, 0.4), (-3.0, 0, 0.12), m['iron'], bevel=0.01))
    parts.append(kit.cylinder('nişan-çarkı', 0.11, 0.03, (-0.4, 0.32, 0.86), m['iron'], verts=16, rot=(pi / 2, 0, 0)))
    gun = join(parts, 'top')
    for p in gun.data.polygons:
        p.use_smooth = True
    return gun


def guns(m):
    proto = field_gun(m)
    placed = []
    for i in range(GUNS):
        c = LINE_O + LINE_D * (GUN_STEP * i)
        # Namlu sıranın sağına bakar (çizgiye dik), az dağınık.
        heading = math.atan2(LINE_D.y, LINE_D.x) - pi / 2 - math.radians(52) + rng.uniform(-0.05, 0.05)
        o = kit.instance(proto, f'top-{i}', (c.x, c.y, -0.04), rot=(0, 0, heading))
        placed.append(o)
    bpy.data.objects.remove(proto)
    return placed


# ---------------------------------------------------------------- kale ---

def fortress(m):
    """Sol duvar (eğimli skarp + korkuluk), arkada çapraz duvar ve ortasında kapı kulesi."""
    # Sol duvar: kesit (x, z) çizgiye dik; y boyunca çizgiyle aynı açıyla kayar.
    prof = [(0.0, 0.0), (0.0, 0.0), (1.6, 9.0), (1.2, 9.0), (1.2, 10.4), (2.2, 10.4), (2.2, 9.0), (3.4, 9.0), (3.4, -0.5), (0.0, -0.5)]
    verts, faces = [], []
    ys = [-6.0 + 2.0 * k for k in range(48)]
    for y in ys:
        x0 = wall_x(y)
        for (dx, z) in prof:
            # Duvar sola doğru kalınlaşır: skarpın dibi x0, tepesi x0 - 1.6.
            verts.append((x0 - dx, y, z))
    mcount = len(prof)
    for i in range(len(ys) - 1):
        for j in range(mcount - 1):
            a = i * mcount + j
            faces.append((a, a + 1, a + 1 + mcount, a + mcount))
    wall = kit.mesh_object('sol-duvar', verts, faces, m['stone'], smooth=False)
    # Mazgallar: korkuluğun üstünde aralıklı taş bloklar.

    # Arka duvar: kapının iki yanında uzanır.
    gy = GATE.y
    kit.box('arka-duvar-sol', (40.0, 4.0, 10.0), (GATE.x - 26.5, gy + 2.0, 5.0), m['stone'], bevel=0.05)
    kit.box('arka-duvar-sağ', (60.0, 4.0, 10.0), (GATE.x + 36.5, gy + 2.0, 5.0), m['stone'], bevel=0.05)
    # Kapı kulesi: masif blok, yuvarlak kemerli geçit (boolean), kemer taşları, korniş, alınlık.
    gx = GATE.x
    tower = kit.box('kapı-kulesi', (17.0, 8.0, 19.0), (gx, gy + 1.0, 9.5), m['stone_gate'], bevel=0.05)
    cut = kit.box('geçit-oyuk', (4.6, 10.0, 6.0), (gx, gy + 1.0, 3.0))
    arch = kit.cylinder('geçit-kemer', 2.3, 10.0, (gx, gy + 1.0, 6.0), None, verts=64, rot=(pi / 2, 0, 0), smooth=False)
    for c in (cut, arch):
        mod = tower.modifiers.new('geçit', 'BOOLEAN')
        mod.object = c
        mod.operation = 'DIFFERENCE'
        c.hide_render = True
        c.hide_viewport = True
    # Kemer taşları (dışa taşan halka) ve kilit taşı.
    for k in range(15):
        a = pi * k / 14
        vb = kit.box('kemer-taşı', (0.55, 0.5, 0.9), (gx + 2.75 * math.cos(a), gy - 3.15, 6.0 + 2.75 * math.sin(a)), m['stone_gate'], bevel=0.03)
        vb.rotation_euler = (0, -(a - pi / 2), 0)
    kit.box('kilit-taşı', (0.8, 0.7, 1.2), (gx, gy - 3.2, 8.85), m['stone_gate'], bevel=0.04)
    # Rustik kaplama: kapının iki yanında yatay derin derzli bantlar.
    for k in range(7):
        for side in (-1, 1):
            kit.box('rustik', (5.2, 0.35, 0.82), (gx + side * 5.3, gy - 3.1, 0.45 + k * 0.9), m['stone_gate'], bevel=0.06)
    # Korniş ve alınlık.
    kit.box('korniş', (18.0, 9.0, 0.7), (gx, gy + 1.0, 19.3), m['stone_gate'], bevel=0.08)
    kit.box('korniş-alt', (17.6, 8.6, 0.3), (gx, gy + 1.0, 18.8), m['stone_gate'], bevel=0.05)
    ped = kit.mesh_object('alınlık', [(gx - 8.5, gy - 3.2, 19.6), (gx + 8.5, gy - 3.2, 19.6), (gx, gy - 3.2, 23.0)],
                          [(0, 1, 2)], m['stone_gate'], smooth=False)
    sol = ped.modifiers.new('kalınlık', 'SOLIDIFY')
    sol.thickness = 2.0
    for side in (-1, 1):
        kit.box('kule-ayak', (1.6, 1.0, 18.6), (gx + side * 8.0, gy - 3.4, 9.3), m['stone_gate'], bevel=0.04)
        kit.sphere('kule-topuz', 0.6, (gx + side * 8.0, gy - 3.4, 20.4), m['stone_gate'])
    # Geçidin içi: arkada sıcak ışıklı avlu (meşaleler) görünür.
    inner = kit.emission('geçit-ışık', (1.0, 0.55, 0.22), 2.5)
    kit.box('geçit-dip', (4.6, 0.2, 8.4), (gx, gy + 5.3, 4.2), inner).visible_shadow = False
    kit.box('geçit-taban', (4.6, 10.0, 0.1), (gx, gy + 1.0, 0.0), m['mud'])


def braziers(m):
    """Kapının iki yanında üç ayaklı demir mangal: sepette kor + alev kartları + titreyen ışık."""
    out = []
    for side in (-1, 1):
        x, y = GATE.x + side * 4.4, GATE.y - 5.0
        for k in range(3):
            a = 2 * pi * k / 3 + 0.3
            leg = kit.cylinder('mangal-ayak', 0.04, 2.2, (x + 0.35 * math.cos(a), y + 0.35 * math.sin(a), 1.05), m['iron'], verts=8)
            leg.rotation_euler = (0.16 * math.sin(a), -0.16 * math.cos(a), 0)
        basket = kit.lathe('mangal-sepet', [(0.0, 0.0), (0.35, 0.0), (0.55, 0.45), (0.58, 0.5), (0.0, 0.5)],
                           (x, y, 2.0), m['iron'], steps=24)
        kit.sphere('kor', 0.42, (x, y, 2.45), m['ember'], seg=16).scale = (1, 1, 0.35)
        flames = []
        for j in range(5):
            f = kit.lathe('alev', [(0.0, 0), (0.18, 0.05), (0.22, 0.35), (0.14, 0.75), (0.05, 1.1), (0.0, 1.25)],
                          (x + rng.uniform(-0.15, 0.15), y + rng.uniform(-0.15, 0.15), 2.45), flame_mat(), steps=12)
            f.visible_shadow = False
            flames.append(f)
        lt = kit.light('mangal-ışığı', 'POINT', (x, y, 3.2), 2200.0, color=(1.0, 0.48, 0.16), size=0.4)
        out.append(Fire(flames, lt))
    return out


FLAME = None


def flame_mat():
    global FLAME
    if FLAME:
        return FLAME
    mat = bpy.data.materials.new('alev')
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.remove(kit.principled(mat))
    tc = kit.node(nt, 'ShaderNodeTexCoord')
    sep = kit.node(nt, 'ShaderNodeSeparateXYZ')
    kit.link(nt, tc.outputs['Generated'], sep.inputs['Vector'])
    ramp = kit.node(nt, 'ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (1.0, 0.75, 0.35, 1)
    ramp.color_ramp.elements[1].position = 1.0
    ramp.color_ramp.elements[1].color = (0.9, 0.22, 0.03, 1)
    kit.link(nt, sep.outputs['Z'], ramp.inputs['Fac'])
    em = kit.node(nt, 'ShaderNodeEmission')
    em.inputs['Strength'].default_value = 45.0
    kit.link(nt, ramp.outputs['Color'], em.inputs['Color'])
    # Kenarlar saydamlaşır: alev dolu bir koni gibi durmasın.
    lw = kit.node(nt, 'ShaderNodeLayerWeight')
    lw.inputs['Blend'].default_value = 0.4
    tr = kit.node(nt, 'ShaderNodeBsdfTransparent')
    mix = kit.node(nt, 'ShaderNodeMixShader')
    kit.link(nt, lw.outputs['Facing'], mix.inputs[0])
    kit.link(nt, em.outputs[0], mix.inputs[1])
    kit.link(nt, tr.outputs[0], mix.inputs[2])
    kit.link(nt, mix.outputs[0], nt.nodes['Material Output'].inputs['Surface'])
    FLAME = mat
    return mat


class Fire:
    """Mangal ateşi: alev kartları dönüp boy değiştirir, ışık titrer; hepsi döngü periyodunda
    tam sayıda salınım (dikişte sıçramaz)."""

    def __init__(self, flames, light):
        self.flames = flames
        self.light = light
        self.base = light.data.energy
        self.phase = rng.uniform(0, 6.28)

    def at(self, f):
        u = 2 * pi * (f % PERIOD) / PERIOD
        w = 0.12 * math.sin(17 * u + self.phase) + 0.08 * math.sin(41 * u + 2 * self.phase) + 0.05 * math.sin(83 * u)
        self.light.data.energy = self.base * (1 + w)
        for i, fl in enumerate(self.flames):
            k = 1 + 0.25 * math.sin(29 * u + 1.3 * i + self.phase) + 0.12 * math.sin(67 * u + i)
            fl.scale = (1 - 0.15 * (k - 1), 1 - 0.15 * (k - 1), k)
            fl.rotation_euler = (0.18 * math.sin(23 * u + i), 0.18 * math.sin(31 * u + 2 * i), 0.5 * i + 3 * u)


def soldiers(m):
    """Kapının önünde iki blok asker: sisin içinde siluet (başlık, kaput, omuzda tüfek)."""
    parts = [
        kit.box('gövde', (0.36, 0.26, 0.78), (0, 0, 1.12), m['cloth_dark']),
        kit.box('etek', (0.46, 0.34, 0.5), (0, 0, 0.62), m['cloth_dark']),
        kit.box('bacak', (0.14, 0.16, 0.42), (-0.09, 0, 0.21), m['cloth_dark']),
        kit.box('bacak', (0.14, 0.16, 0.42), (0.09, 0, 0.21), m['cloth_dark']),
        kit.sphere('baş', 0.11, (0, 0, 1.62), m['cloth_dark'], seg=12),
        kit.cylinder('şapka', 0.13, 0.12, (0, 0, 1.75), m['cloth_dark'], verts=12),
        kit.cylinder('tüfek', 0.02, 1.5, (0.2, 0.05, 1.45), m['cloth_dark'], verts=6),
    ]
    proto = join(parts, 'asker')
    for bx, by, cols in ((GATE.x - 1.5, GATE.y - 11.0, 9), (GATE.x + 9.5, GATE.y - 13.0, 8), (GATE.x + 1.0, GATE.y - 19.0, 7)):
        for r in range(2):
            for c in range(cols):
                x = bx + (c - (cols - 1) / 2) * 1.15 + rng.uniform(-0.06, 0.06)
                y = by + r * 1.4 + rng.uniform(-0.06, 0.06)
                kit.instance(proto, 'asker', (x, y, 0.0), rot=(0, 0, pi + rng.uniform(-0.05, 0.05)))
    bpy.data.objects.remove(proto)


# ----------------------------------------------------------------- bayrak ---

FLAG = {'kind': 'fly', 'cols': 36, 'rows': 24, 'w': 4.2, 'h': 2.8, 'settle': 160, 'capture': 560,
        'seed': 31, 'quality': 10, 'mass': 0.06, 'tension': 18.0, 'compression': 5.0, 'shear': 6.0,
        'bending': 0.6, 'air': 1.0, 'gravity': 0.6, 'wind': 260.0, 'gust': 0.3, 'yaw': 4.0, 'swing': 12.0,
        'turb': 420.0, 'turb_size': 0.9, 'turb_speed': 3.0}


def flags(m, mat, raw):
    loop = kit.make_loop(raw, PERIOD, fade=36)
    actors = []
    for i in (2.0, 3.5, 5.0):
        y = LINE_O.y + LINE_D.y * GUN_STEP * (i + 0.45)
        x = wall_x(y) + 2.2
        h = 9.0
        kit.cylinder('direk', 0.07, h, (x, y, h / 2), m['wood'], verts=12)
        kit.lathe('direk-ucu', [(0.0, 0), (0.1, 0), (0.12, 0.08), (0.04, 0.16), (0.09, 0.3), (0.0, 0.55)],
                  (x, y, h), m['gold'], steps=16)
        # Bayrak gönderden sağa (rüzgâr yönü +x'e yakın) uçar; bez yerel x'i gönderden dışa.
        c = kit.Cloth(f'bayrak-{int(i * 10)}', loop, FLAG, mat, (x + 0.08, y, h - 1.6), rot=(0, 0, math.radians(-18)),
                      offset=int(i * 53) % PERIOD, mirror=False, subsurf=1, thickness=0.004)
        actors.append(c)
    return actors


# ------------------------------------------------------------- gök ve sis ---

def sky_and_fog():
    sc = bpy.context.scene
    nt = sc.world.node_tree
    nt.nodes.clear()
    out = kit.node(nt, 'ShaderNodeOutputWorld')
    bg = kit.node(nt, 'ShaderNodeBackground')
    tc = kit.node(nt, 'ShaderNodeTexCoord')
    sep = kit.node(nt, 'ShaderNodeSeparateXYZ')
    kit.link(nt, tc.outputs['Generated'], sep.inputs['Vector'])
    # Ufuk (z≈0) sıcak şafak yarığı, yukarı doğru kurşuni; gürültü bulutları.
    ramp = kit.node(nt, 'ShaderNodeValToRGB')
    el = ramp.color_ramp.elements
    el[0].position = 0.0
    el[0].color = (0.02, 0.02, 0.025, 1)
    e1 = el.new(0.495)
    e1.color = (0.06, 0.05, 0.05, 1)
    e2 = el.new(0.505)
    e2.color = (1.0, 0.5, 0.24, 1)
    e3 = el.new(0.545)
    e3.color = (0.75, 0.38, 0.26, 1)
    e4 = el.new(0.62)
    e4.color = (0.26, 0.2, 0.21, 1)
    el[-1].position = 1.0
    el[-1].color = (0.08, 0.085, 0.1, 1)
    kit.link(nt, kit.map_range(nt, sep.outputs['Z'], -1.0, 1.0, 0.0, 1.0), ramp.inputs['Fac'])
    clouds = kit.node(nt, 'ShaderNodeTexNoise')
    clouds.inputs['Scale'].default_value = 3.5
    clouds.inputs['Detail'].default_value = 8.0
    clouds.inputs['Roughness'].default_value = 0.6
    mp = kit.node(nt, 'ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (1.0, 1.0, 4.0)
    kit.link(nt, tc.outputs['Generated'], mp.inputs['Vector'])
    kit.link(nt, mp.outputs['Vector'], clouds.inputs['Vector'])
    cm = kit.node(nt, 'ShaderNodeMix')
    cm.data_type = 'RGBA'
    cm.blend_type = 'MULTIPLY'
    kit.link(nt, ramp.outputs['Color'], cm.inputs['A'])
    kit.link(nt, kit.map_range(nt, clouds.outputs['Fac'], 0.35, 0.65, 0.3, 1.25), cm.inputs['Factor'])
    cm.inputs['B'].default_value = (0.35, 0.33, 0.33, 1)
    kit.link(nt, cm.outputs['Result'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 1.2
    kit.link(nt, bg.outputs[0], out.inputs['Surface'])
    # Alçak şafak güneşi kapının arkasından (ters ışık): soğuk, zayıf; kale duvarı gölgede.
    sun = kit.light('şafak', 'SUN', (0, 0, 50), 0.7, color=(1.0, 0.6, 0.36), size=math.radians(3.0))
    sun.rotation_euler = Vector((-0.25, -1.0, -0.12)).normalized().to_track_quat('-Z', 'Y').to_euler()
    # Gökten soğuk dolgu: sis gri-mavi okunsun.
    fill = kit.light('gök-dolgu', 'SUN', (0, 0, 50), 0.75, color=(0.55, 0.65, 0.86), size=math.radians(40))
    fill.rotation_euler = Vector((0.2, 0.3, -1.0)).normalized().to_track_quat('-Z', 'Y').to_euler()
    if OPT['novol']:
        return
    # Yer sisi: yükseldikçe incelir (üstel), gürültüyle yamalı, yavaşça sürüklenir.
    vol = bpy.data.materials.new('sis')
    vol.use_nodes = True
    vt = vol.node_tree
    vt.nodes.remove(kit.principled(vol))
    pv = kit.node(vt, 'ShaderNodeVolumePrincipled')
    pv.inputs['Color'].default_value = (0.74, 0.79, 0.87, 1)
    pv.inputs['Anisotropy'].default_value = 0.45
    tco = kit.node(vt, 'ShaderNodeTexCoord')
    mp = kit.node(vt, 'ShaderNodeMapping')
    kit.link(vt, tco.outputs['Object'], mp.inputs['Vector'])
    n = kit.node(vt, 'ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = 0.06
    n.inputs['Detail'].default_value = 3.0
    kit.link(vt, mp.outputs['Vector'], n.inputs['Vector'])
    patch = kit.map_range(vt, n.outputs['Fac'], 0.32, 0.68, 0.35, 1.5)
    sepz = kit.node(vt, 'ShaderNodeSeparateXYZ')
    kit.link(vt, tco.outputs['Object'], sepz.inputs['Vector'])
    # Kutunun merkezi z = 10: nesne z'si -10 tabanda. exp(-(z+10)/4.5)
    zz = kit.node(vt, 'ShaderNodeMath', operation='ADD')
    kit.link(vt, sepz.outputs['Z'], zz.inputs[0])
    zz.inputs[1].default_value = 10.0
    sc_ = kit.node(vt, 'ShaderNodeMath', operation='MULTIPLY')
    kit.link(vt, zz.outputs[0], sc_.inputs[0])
    sc_.inputs[1].default_value = -1.0 / 3.0
    ex = kit.node(vt, 'ShaderNodeMath', operation='EXPONENT')
    kit.link(vt, sc_.outputs[0], ex.inputs[0])
    dens = kit.node(vt, 'ShaderNodeMath', operation='MULTIPLY')
    kit.link(vt, ex.outputs[0], dens.inputs[0])
    kit.link(vt, patch, dens.inputs[1])
    base = kit.node(vt, 'ShaderNodeMath', operation='MULTIPLY_ADD')
    kit.link(vt, dens.outputs[0], base.inputs[0])
    base.inputs[1].default_value = 0.055
    base.inputs[2].default_value = 0.003
    kit.link(vt, base.outputs[0], pv.inputs['Density'])
    kit.link(vt, pv.outputs['Volume'], vt.nodes['Material Output'].inputs['Volume'])
    box = kit.box('sis', (140.0, 150.0, 20.0), (5.0, 55.0, 10.0), vol)
    box.visible_shadow = False
    loc = mp.inputs['Location']
    for f in (0, PERIOD + FADE):
        loc.default_value = (0.0, 0.0, 0.0) if f == 0 else (-4.5 * (PERIOD + FADE) / PERIOD, 0.0, 0.0)
        loc.keyframe_insert('default_value', frame=f)
    bpy.context.scene.cycles.volume_step_rate = 6.0


def barracks(m):
    """Sağda sisin içinde kışla blokları: uzun taş yapılar, birkaç ışıklı pencere (sağ yarı
    boş bir sis duvarıydı). Pencereler ışıyan kart, gölge vermez."""
    lit = kit.emission('pencere-ışığı', (1.0, 0.62, 0.3), 3.0)
    dark = kit.material('pencere-karanlık', base=(0.01, 0.01, 0.012), rough=0.3)
    for (x, y, L, H, rot) in ((44.0, 78.0, 30.0, 10.0, 0.0), (34.0, 112.0, 40.0, 11.0, 0.0)):
        b = kit.box('kışla', (8.0, L, H), (x, y, H / 2), m['stone'], rot=(0, 0, rot))
        kit.box('kışla-çatı', (8.6, L + 0.6, 0.6), (x, y, H + 0.3), m['iron'], rot=(0, 0, rot))
        for fl in range(3):
            for k in range(int(L / 3.2)):
                yy = y - L / 2 + 1.6 + k * 3.2
                zz = 2.0 + fl * (H - 3.0) / 3
                w = kit.box('pencere', (0.1, 1.0, 1.6), (x - 4.02 * math.cos(rot) + (yy - y) * -math.sin(rot) * 0,
                                                       yy, zz), lit if rng.random() < 0.12 else dark)
                w.visible_shadow = False


def ground(m):
    bpy.ops.mesh.primitive_plane_add(size=1, location=(5.0, 55.0, 0.0))
    g = kit.active()
    g.name = 'avlu'
    g.scale = (160, 180, 1)
    bpy.ops.object.transform_apply(scale=True)
    kit.assign(g, m['mud'])
    # Yakın plan için gerçek kabartı: kameranın önünde ince ızgara + yer değiştirme.
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=200, y_subdivisions=200, size=1, location=(0.0, 9.0, 0.002))
    near = kit.active()
    near.name = 'avlu-yakın'
    near.scale = (18, 20, 1)
    bpy.ops.object.transform_apply(scale=True)
    tex = bpy.data.textures.new('çamur-kabartı', 'CLOUDS')
    tex.noise_scale = 0.6
    d = near.modifiers.new('kabartı', 'DISPLACE')
    d.texture = tex
    d.strength = 0.08
    d.mid_level = 0.6
    kit.assign(near, m['mud'])


# ------------------------------------------------------------------ kamera ---

def camera():
    cam = kit.camera(lens=35, fstop=2.8, focus=13.0, clip=(0.05, 600))
    base = Vector((-0.9, -3.2, 1.05))
    tgt = Vector((2.2, 60.0, 3.2))

    def pos(u):
        return base + Vector((kit.drift(u, 0.7) - 0.35, kit.drift(u, 0.5), kit.drift(u, 0.05)))

    def target(u):
        return tgt + Vector((kit.drift(u, 0.8) - 0.4, 0, 0))

    kit.orbit_camera(cam, PERIOD, range(0, PERIOD + FADE), pos, target)


def main():
    sc = kit.setup(OPT, exposure=0.6, bounces=(8, 3, 3, 6, 0))
    raw = kit.simulate_cloth(FLAG)
    m = materials()
    ground(m)
    fortress(m)
    guns(m)
    fires = braziers(m)
    soldiers(m)
    actors = flags(m, flag_material(), raw)
    sky_and_fog()
    barracks(m)
    camera()
    sc.frame_start, sc.frame_end = 0, PERIOD + FADE - 1

    def per_frame(f):
        for a in actors + fires:
            a.at(f)

    kit.render(sc, OPT, PERIOD, FADE, per_frame)


main()
