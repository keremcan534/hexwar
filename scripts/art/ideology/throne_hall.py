"""Muhafazakârlar: imparatorluk taht salonu, ilk ışık (Kerem 2026-11-29, konsept A).

Uzun cilalı mermer salon; iki sıra yivli sütun, kasetli tavan, sağda kemerli yüksek
pencerelerden günışığı tütsü pusunu yarar ve zemine pencere izi düşürür; salonun sonunda
basamaklı kürsüde kadife sayvanın altında boş, yaldızlı taht. Sütunların önünden ve pencere
aralarından taç-küre amblemli mavi ipek sancaklar sarkar (bez simülasyonu, döngülü).

Kadraj kuralı: sol üçlü gölgedeki sütun sırasıdır (menü yazıları orada), en parlak ışık ve
taht sağ ortada, sağ üst köşe tavanın koyusunda kalır (ideoloji seçicisi orada).

Hareket: kamera halı boyunca yavaşça ilerleyip geri döner (gerçek döngü), sancaklar salınır,
pus ağır ağır akar.

    blender -b -P scripts/art/ideology/throne_hall.py -- --out .shots/ideology/throne/prev \
        --res 960 540 --samples 48 --still 0
"""
import math
import os
import sys

import bpy
import bmesh
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit  # noqa: E402

OPT = kit.args({'out': os.path.join(kit.ROOT, '.shots', 'ideology', 'throne', 'anim'), 'samples': 160})
PERIOD = 240   # 10 sn döngü
FADE = 24      # erime payı (pus akar; bezler zaten döngülü)
rng = kit.seeded(1905)
TEX = os.path.join(kit.ROOT, 'assets', 'incoming', 'ideoloji')

# Salon ölçüsü (metre): x sağ, y salonun derinliği, z yukarı. İlk denemede salon 56 m'ydi:
# taht kadrajda bir pul kadar kalıyordu; beş sütun aralığı konseptin derinliğidir.
# Yan nefler dar: sağdaki pencereler sağ sütun sırasının hemen arkasında, ışık sütunların
# arasından salona dökülür (20 m genişlikte pencereler kamerayı sıyırıp yarık gibi kalıyordu).
HALL_W = 16.0
COL_X = 5.6          # sütun sıralarının ekseni (±)
COL_Y = [4.0 + 6.0 * i for i in range(5)]  # 4 … 28
SHAFT_R = 0.56
PED_H = 1.2
SHAFT_H = 8.4
CAP_H = 1.2
ENT_Z = PED_H + SHAFT_H + CAP_H      # saçaklık tabanı (10.8)
CEIL_Z = 14.4
DAIS_Y = 33.0
BACK_Y = 40.0
# İlk sütun aralığında pencere yok: oradan giren güneş sol üst duvara, menü yazılarının üstüne vuruyordu.
WIN_Y = [13.0 + 6.0 * i for i in range(4)]  # sütun aralarına denk gelen pencereler
SILL, WIN_TOP, WIN_W = 1.0, 10.4, 3.3


# ------------------------------------------------------------------ malzeme ---

def materials():
    m = {}
    m['floor'] = floor_material()
    # İlk denemede damar beyaz ve sert çıktı (ucuz fayans gibi): damar tabana yakın, yumuşak.
    m['col'] = kit.marble('sütun-mermer', base=(0.13, 0.133, 0.145), vein=(0.24, 0.245, 0.26), rough=0.2, scale=0.8)
    m['ped'] = kit.marble('kaide-mermer', base=(0.07, 0.072, 0.08), vein=(0.18, 0.18, 0.19), rough=0.14, scale=1.1)
    m['wall'] = kit.stone('duvar', (0.16, 0.17, 0.19), rough=(0.55, 0.8), scale=1.6, spread=0.18, bump_strength=0.05)
    m['panel'] = kit.marble('pano-mermer', base=(0.06, 0.07, 0.09), vein=(0.22, 0.23, 0.26), rough=0.18, scale=1.4)
    m['gold'] = kit.gold('yaldız', base=(0.80, 0.56, 0.24), rough=(0.22, 0.42))
    m['gold_dark'] = kit.gold('yaldız-koyu', base=(0.55, 0.37, 0.15), rough=(0.3, 0.55))
    m['ceil'] = kit.material('tavan', base=(0.06, 0.065, 0.08), rough=0.7)
    kit.color_variation(m['ceil'], (0.06, 0.065, 0.08), spread=0.2, scale=2.0)
    m['velvet_blue'] = velvet('kadife-mavi', (0.018, 0.035, 0.12))
    m['velvet_red'] = velvet('kadife-kırmızı', (0.22, 0.018, 0.025))
    m['glass'] = kit.material('cam', base=(0.92, 0.95, 1.0), rough=0.12, transmission=1.0, ior=1.45)
    m['lead'] = kit.material('kurşun', base=(0.04, 0.04, 0.045), rough=0.5, metal=0.6)
    m['candle'] = kit.material('mum', base=(0.86, 0.83, 0.76), rough=0.45, sss=0.35)
    return m


def floor_material():
    """Büyük mermer levhalar: iki ton dama, ince derz, cilalı (derzde ve aşınmış yerde mat)."""
    mat = bpy.data.materials.new('zemin')
    mat.use_nodes = True
    nt = mat.node_tree
    p = kit.principled(mat)
    tc = kit.node(nt, 'ShaderNodeTexCoord')
    # Levha ızgarası (1.8 m). Tuğla dokusunun rengi levha başına rastgele iki ton arasıdır
    # (ton derzle hizalı kalır), Fac çıkışı derz maskesidir (1 = derz).
    brick = kit.node(nt, 'ShaderNodeTexBrick')
    brick.offset = 0.0
    brick.squash = 1.0
    brick.inputs['Scale'].default_value = 1.0 / 1.8
    brick.inputs['Mortar Size'].default_value = 0.004
    brick.inputs['Mortar Smooth'].default_value = 0.2
    brick.inputs['Brick Width'].default_value = 1.0
    brick.inputs['Row Height'].default_value = 1.0
    brick.inputs['Bias'].default_value = 0.0
    brick.inputs['Color1'].default_value = (0.03, 0.032, 0.04, 1)
    brick.inputs['Color2'].default_value = (0.12, 0.125, 0.14, 1)
    brick.inputs['Mortar'].default_value = (0.012, 0.012, 0.013, 1)
    kit.link(nt, tc.outputs['Object'], brick.inputs['Vector'])
    # Damar: bükülmüş dalga.
    wave = kit.node(nt, 'ShaderNodeTexWave')
    wave.inputs['Scale'].default_value = 0.9
    wave.inputs['Distortion'].default_value = 16.0
    wave.inputs['Detail'].default_value = 8.0
    wave.inputs['Detail Scale'].default_value = 1.8
    kit.link(nt, tc.outputs['Object'], wave.inputs['Vector'])
    noise = kit.node(nt, 'ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 1.4
    noise.inputs['Detail'].default_value = 10.0
    kit.link(nt, tc.outputs['Object'], noise.inputs['Vector'])
    vein = kit.node(nt, 'ShaderNodeMath', operation='MULTIPLY')
    kit.link(nt, wave.outputs['Fac'], vein.inputs[0])
    kit.link(nt, noise.outputs['Fac'], vein.inputs[1])
    vr = kit.node(nt, 'ShaderNodeValToRGB')
    vr.color_ramp.elements[0].position = 0.25
    vr.color_ramp.elements[0].color = (0, 0, 0, 1)
    vr.color_ramp.elements[1].position = 0.55
    vr.color_ramp.elements[1].color = (1, 1, 1, 1)
    kit.link(nt, vein.outputs[0], vr.inputs['Fac'])
    # Levha tonu + damar (damar derzde görünmez: derz rengi tuğla çıkışında zaten var).
    veined = kit.node(nt, 'ShaderNodeMix')
    veined.data_type = 'RGBA'
    veined.blend_type = 'ADD'
    kit.link(nt, brick.outputs['Color'], veined.inputs['A'])
    veined.inputs['B'].default_value = (0.07, 0.07, 0.075, 1)
    vm = kit.node(nt, 'ShaderNodeMath', operation='MULTIPLY')
    kit.link(nt, vr.outputs['Color'], vm.inputs[0])
    inv = kit.node(nt, 'ShaderNodeMath', operation='SUBTRACT')
    inv.inputs[0].default_value = 1.0
    kit.link(nt, brick.outputs['Fac'], inv.inputs[1])
    kit.link(nt, inv.outputs[0], vm.inputs[1])
    kit.link(nt, vm.outputs[0], veined.inputs['Factor'])
    kit.link(nt, veined.outputs['Result'], p.inputs['Base Color'])
    # Pürüz: cilalı (0.04) + aşınmış lekeler (0.18) + derz (0.6).
    wear = kit.node(nt, 'ShaderNodeTexNoise')
    wear.inputs['Scale'].default_value = 0.35
    wear.inputs['Detail'].default_value = 6.0
    kit.link(nt, tc.outputs['Object'], wear.inputs['Vector'])
    r = kit.map_range(nt, wear.outputs['Fac'], 0.35, 0.75, 0.04, 0.18)
    rg = kit.node(nt, 'ShaderNodeMath', operation='MAXIMUM')
    kit.link(nt, r, rg.inputs[0])
    gm = kit.node(nt, 'ShaderNodeMath', operation='MULTIPLY')
    kit.link(nt, brick.outputs['Fac'], gm.inputs[0])
    gm.inputs[1].default_value = 0.6
    kit.link(nt, gm.outputs[0], rg.inputs[1])
    kit.link(nt, rg.outputs[0], p.inputs['Roughness'])
    b = kit.node(nt, 'ShaderNodeBump')
    b.inputs['Strength'].default_value = 0.25
    b.inputs['Distance'].default_value = 0.002
    kit.link(nt, brick.outputs['Fac'], b.inputs['Height'])
    kit.link(nt, b.outputs['Normal'], p.inputs['Normal'])
    kit.pin(p, ['Coat Weight', 'Clearcoat'], 0.0)
    return mat


def velvet(name, color):
    """Kadife: koyu taban, kenarda parlayan tüy (sheen), mat."""
    mat = kit.material(name, base=color, rough=0.85, sheen=1.0, sheen_rough=0.3, spec=0.15)
    p = kit.principled(mat)
    kit.pin(p, 'Sheen Tint', (min(1, color[0] * 6 + 0.25), min(1, color[1] * 6 + 0.25), min(1, color[2] * 6 + 0.25), 1))
    kit.bump(mat, scale=60.0, strength=0.05)
    return mat


BANNER_TEX = os.path.join(TEX, 'sancak-muhafazakar-uzun.webp')


def banner_material():
    return kit.flag_material('sancak-mavi', BANNER_TEX, translucency=0.12, sheen=0.7, alpha=True)


# ------------------------------------------------------------------ yapı ---

def extrude_profile(name, profile, y0, y1, mat, x_flip=False):
    """(x, z) profilini y0'dan y1'e çeker: saçaklık, korniş, pervaz."""
    bm = bmesh.new()
    sgn = -1 if x_flip else 1
    a = [bm.verts.new((sgn * x, y0, z)) for (x, z) in profile]
    b = [bm.verts.new((sgn * x, y1, z)) for (x, z) in profile]
    n = len(profile)
    for i in range(n - 1):
        f = (a[i], a[i + 1], b[i + 1], b[i]) if not x_flip else (a[i], b[i], b[i + 1], a[i + 1])
        bm.faces.new(f)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    kit.assign(o, mat)
    return o


def fluted_shaft(name, r0, h, flutes=24, depth=0.035, rings=8, mat=None):
    """Yivli gövde: her yiv yarım daire oluk, aralarında düz şerit; hafif şişkinlik (entasis)."""
    seg = flutes * 8
    bm = bmesh.new()
    rings_v = []
    for k in range(rings + 1):
        z = h * k / rings
        t = z / h
        swell = 1.0 + 0.015 * math.sin(math.pi * t * 0.9) - 0.04 * t
        ring = []
        for s in range(seg):
            th = 2 * math.pi * s / seg
            ph = (s % 8) / 8.0
            # Oluk: 0..0.8 aralığında yarım daire, 0.8..1 düz şerit.
            g = math.sin(math.pi * ph / 0.8) if ph < 0.8 else 0.0
            r = r0 * swell - depth * g
            ring.append(bm.verts.new((r * math.cos(th), r * math.sin(th), z)))
        rings_v.append(ring)
    for k in range(rings):
        for s in range(seg):
            a, b = rings_v[k][s], rings_v[k][(s + 1) % seg]
            c, d = rings_v[k + 1][(s + 1) % seg], rings_v[k + 1][s]
            bm.faces.new((a, b, c, d))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    for p in me.polygons:
        p.use_smooth = True
    if mat:
        kit.assign(o, mat)
    return o


def column_parts(m):
    """Tek sütunun parçaları (kaide, gövde, başlık); kopyalar aynı ağı paylaşır."""
    parts = []
    k = SHAFT_R / 0.62  # profiller 0.62 m gövdeye göre çizildi
    ped = kit.box('kaide', (1.9 * k, 1.9 * k, PED_H - 0.35), (0, 0, (PED_H - 0.35) / 2), m['ped'], bevel=0.02)
    parts.append(ped)
    # Attik taban: plint + iki torus + skotia (yaldızlı halka).
    base = kit.lathe('taban', [(0.0, 0), (0.9 * k, 0), (0.9 * k, 0.08), (0.86 * k, 0.1), (0.84 * k, 0.16), (0.78 * k, 0.2),
                               (0.72 * k, 0.22), (0.7 * k, 0.26), (0.74 * k, 0.29), (0.74 * k, 0.32), (0.69 * k, 0.35), (0.0, 0.35)],
                     (0, 0, PED_H - 0.35), m['col'], steps=64)
    parts.append(base)
    ring = kit.lathe('taban-halka', [(0.0, 0), (0.705 * k, 0), (0.725 * k, 0.03), (0.705 * k, 0.06), (0.0, 0.06)],
                     (0, 0, PED_H - 0.06), m['gold'], steps=64)
    parts.append(ring)
    shaft = fluted_shaft('gövde', SHAFT_R, SHAFT_H, mat=m['col'])
    shaft.location = (0, 0, PED_H)
    parts.append(shaft)
    # Başlık: astragal + çan (yaprak dokusu yer değiştirme) + abakus.
    astr = kit.lathe('astragal', [(0.0, 0), (0.6 * k, 0), (0.66 * k, 0.05), (0.6 * k, 0.1), (0.0, 0.1)],
                     (0, 0, PED_H + SHAFT_H), m['gold'], steps=64)
    parts.append(astr)
    bell = kit.lathe('çan', [(0.0, 0), (0.58 * k, 0), (0.6 * k, 0.2), (0.66 * k, 0.45), (0.76 * k, 0.7), (0.9 * k, 0.95),
                             (0.96 * k, 1.05), (0.0, 1.05)],
                     (0, 0, PED_H + SHAFT_H + 0.08), m['gold'], steps=96)
    sub = bell.modifiers.new('ince', 'SUBSURF')
    sub.levels = 2
    sub.render_levels = 2
    tex = bpy.data.textures.new('akantus', 'VORONOI')
    tex.noise_scale = 0.09
    disp = bell.modifiers.new('yaprak', 'DISPLACE')
    disp.texture = tex
    disp.strength = 0.07
    disp.mid_level = 0.6
    parts.append(bell)
    abacus = kit.box('abakus', (2.0 * k, 2.0 * k, 0.2), (0, 0, PED_H + SHAFT_H + CAP_H - 0.1), m['gold_dark'], bevel=0.03)
    parts.append(abacus)
    # Köşe volütleri: dört yaldızlı sarmal (yarım torus).
    for q in range(4):
        a = math.pi / 4 + q * math.pi / 2
        bpy.ops.mesh.primitive_torus_add(major_radius=0.13 * k, minor_radius=0.045 * k, major_segments=24, minor_segments=10,
                                         location=(0.82 * k * math.cos(a), 0.82 * k * math.sin(a), PED_H + SHAFT_H + CAP_H - 0.32),
                                         rotation=(math.pi / 2, 0, a + math.pi / 2))
        v = kit.active()
        v.name = 'volüt'
        bpy.ops.object.shade_smooth()
        kit.assign(v, m['gold'])
        parts.append(v)
    return parts


def colonnade(m):
    proto = column_parts(m)
    for side in (-1, 1):
        for y in COL_Y:
            for p in proto:
                o = kit.instance(p, p.name, (p.location.x + side * COL_X, p.location.y + y, p.location.z),
                                 rot=tuple(p.rotation_euler))
                if p.name.startswith('gövde'):
                    o.rotation_euler = (0, 0, rng.uniform(0, 0.3))
    for p in proto:
        bpy.data.objects.remove(p)


def entablature(m):
    """Sütunların üstünde iki yanda boydan boya saçaklık: arşitrav, friz, korniş."""
    prof = [(-1.0, 0), (1.0, 0), (1.0, 0.55), (1.08, 0.6), (1.08, 0.75), (0.98, 0.8), (0.98, 1.6),
            (1.12, 1.66), (1.2, 1.78), (1.45, 1.9), (1.5, 2.05), (1.0, 2.1), (-1.0, 2.1)]
    for side in (-1, 1):
        pts = [(side * COL_X + x * -side, z + ENT_Z) for (x, z) in prof]
        # Profil salonun ortasına bakar: korniş içeri taşar.
        pts = [(side * COL_X - side * x, z + ENT_Z) for (x, z) in prof]
        o = extrude_profile('saçaklık', pts, -6.0, BACK_Y, m['ped'])
        # Frizde yaldız şerit.
        g = [(side * COL_X - side * 1.01, ENT_Z + 0.58), (side * COL_X - side * 1.11, ENT_Z + 0.62),
             (side * COL_X - side * 1.11, ENT_Z + 0.72), (side * COL_X - side * 1.01, ENT_Z + 0.76)]
        extrude_profile('friz-yaldız', g, -6.0, BACK_Y, m['gold'])
        # Saçaklıktan duvara uzanan tavan kirişi (koyu).
        kit.box('kiriş', (abs(HALL_W / 2 - COL_X) + 1.2, BACK_Y + 6.0, 0.6),
                (side * (COL_X + abs(HALL_W / 2 - COL_X) / 2), (BACK_Y - 6.0) / 2, ENT_Z + 1.8), m['ceil'])


def coffered_ceiling(m):
    """Kasetli tavan: kiriş ızgarası, gömme kasetler, her kasette yaldız gül."""
    z = CEIL_Z
    w = 2 * (COL_X - 1.0)
    # Taban levhası (kasetlerin dibi).
    kit.box('tavan-dip', (w + 2.6, BACK_Y + 8, 0.2), (0, (BACK_Y - 8) / 2 + 2, z + 0.7), m['ceil'])
    step = 2.6
    nx = int(w / step)
    xs = [-w / 2 + step * (i + 0.5) for i in range(nx)]
    ys = [-4.0 + step * j for j in range(int((BACK_Y + 4) / step) + 1)]
    beam_mat = m['ped']
    for x in [-w / 2 + step * i for i in range(nx + 1)]:
        kit.box('kiriş-y', (0.36, BACK_Y + 8, 0.7), (x, (BACK_Y - 8) / 2 + 2, z + 0.25), beam_mat, bevel=0.03)
    for y in ys:
        kit.box('kiriş-x', (w, 0.36, 0.7), (0, y, z + 0.25), beam_mat, bevel=0.03)
    rose = kit.lathe('gül', [(0.0, 0), (0.28, 0), (0.24, 0.05), (0.16, 0.08), (0.08, 0.1), (0.0, 0.11)],
                     (0, 0, 0), m['gold'], steps=24)
    rose.rotation_euler = (math.pi, 0, 0)
    for x in xs:
        for y in ys[:-1]:
            kit.instance(rose, 'gül', (x, y + step / 2, z + 0.6), rot=(math.pi, 0, 0))
    bpy.data.objects.remove(rose)
    # Kaset kenarında yaldız çıta (kirişin altı boyunca).
    for x in [-w / 2 + step * i for i in range(nx + 1)]:
        kit.box('çıta', (0.06, BACK_Y + 8, 0.04), (x, (BACK_Y - 8) / 2 + 2, z - 0.12), m['gold_dark'])


def walls(m):
    # Sol duvar (sütunların arkası): koyu mermer panolar ve yarım sütunlar.
    kit.box('sol-duvar', (0.6, BACK_Y + 10, CEIL_Z + 2), (-HALL_W / 2 - 0.3, (BACK_Y - 10) / 2 + 2, (CEIL_Z + 2) / 2), m['wall'])
    for y in COL_Y:
        kit.box('pilaster', (0.5, 1.4, ENT_Z), (-HALL_W / 2 + 0.25, y, ENT_Z / 2), m['col'], bevel=0.02)
    for y0, y1 in zip(COL_Y[:-1], COL_Y[1:]):
        kit.box('pano', (0.12, (y1 - y0) - 2.4, 6.0), (-HALL_W / 2 + 0.06, (y0 + y1) / 2, 4.6), m['panel'], bevel=0.01)
        kit.box('pano-çerçeve', (0.16, (y1 - y0) - 2.2, 0.08), (-HALL_W / 2 + 0.08, (y0 + y1) / 2, 7.64), m['gold_dark'])
        kit.box('pano-çerçeve', (0.16, (y1 - y0) - 2.2, 0.08), (-HALL_W / 2 + 0.08, (y0 + y1) / 2, 1.56), m['gold_dark'])
    # Sağ duvar: kemerli yüksek pencereler. Duvar dilimleri pencere aralarında.
    right = HALL_W / 2
    sill, top, width = SILL, WIN_TOP, WIN_W
    prev = -6.0
    for y in WIN_Y:
        y0, y1 = y - width / 2, y + width / 2
        kit.box('sağ-duvar', (0.8, y0 - prev, CEIL_Z + 2), (right + 0.4, (prev + y0) / 2, (CEIL_Z + 2) / 2), m['wall'])
        kit.box('pencere-alt', (0.8, width, sill), (right + 0.4, y, sill / 2), m['wall'])
        # Kemer: dikdörtgen üst duvarı yarım daire oyulmuş blok.
        arch_top = top
        blk = kit.box('kemer-üst', (0.8, width, CEIL_Z + 2 - (top - width / 2)), (right + 0.4, y, (top - width / 2 + CEIL_Z + 2) / 2), m['wall'])
        cut = kit.cylinder('kemer-oyuk', width / 2, 2.0, (right + 0.4, y, top - width / 2), None, verts=48, rot=(0, math.pi / 2, 0), smooth=False)
        mod = blk.modifiers.new('kemer', 'BOOLEAN')
        mod.object = cut
        mod.operation = 'DIFFERENCE'
        cut.hide_render = True
        cut.hide_viewport = True
        # Pencere çerçevesi (yaldızlı pervaz) ve kayıtlar.
        frame_prof = [(0.0, 0.0), (0.12, 0.0), (0.12, 0.14), (0.0, 0.14)]
        for dy in (-width / 2, width / 2):
            kit.box('pervaz', (0.25, 0.16, top - width / 2 - sill), (right - 0.05, y + dy, (sill + top - width / 2) / 2), m['gold_dark'])
        kit.box('pervaz-alt', (0.3, width + 0.4, 0.14), (right - 0.05, y, sill), m['gold_dark'])
        # Kayıtlar: dikey 3, yatay her 0.8 m; kemerde ışınsal.
        for dx in (-0.75, 0.0, 0.75):
            kit.box('kayıt', (0.05, 0.05, top - sill), (right + 0.35, y + dx, (sill + top) / 2), m['lead'])
        z = sill + 0.8
        while z < top - width / 2:
            kit.box('kayıt', (0.05, width, 0.05), (right + 0.35, y, z), m['lead'])
            z += 0.8
        for k in range(1, 6):
            a = math.pi * k / 6
            L = width / 2
            o = kit.box('kayıt', (0.05, 0.05, L), (right + 0.35, y - math.cos(a) * L / 2, top - width / 2 + math.sin(a) * L / 2), m['lead'])
            # X ekseninde θ dönüşü Z'yi (0, -sinθ, cosθ)'ya çevirir; çubuk (-cos a, sin a) yönünde.
            o.rotation_euler = (math.pi / 2 - a, 0, 0)
        g = kit.box('cam', (0.02, width, top - sill + 0.2), (right + 0.38, y, (sill + top) / 2), m['glass'])
        g.visible_shadow = False
        prev = y1
    kit.box('sağ-duvar', (0.8, BACK_Y + 6 - prev, CEIL_Z + 2), (right + 0.4, (prev + BACK_Y + 6) / 2, (CEIL_Z + 2) / 2), m['wall'])
    # Arka duvar: ortada sayvanın arkası, solda derine açılan kemerli kapı.
    kit.box('arka-duvar', (HALL_W + 2, 0.8, CEIL_Z + 2), (0, BACK_Y + 0.4, (CEIL_Z + 2) / 2), m['wall'])
    door_x = -7.4
    wall = bpy.data.objects['arka-duvar']
    cut = kit.box('kapı-oyuk', (3.4, 2.0, 6.0), (door_x, BACK_Y + 0.4, 3.0))
    cut2 = kit.cylinder('kapı-kemer', 1.7, 2.0, (door_x, BACK_Y + 0.4, 6.0), None, verts=48, rot=(math.pi / 2, 0, 0), smooth=False)
    for c in (cut, cut2):
        mod = wall.modifiers.new('kapı', 'BOOLEAN')
        mod.object = c
        mod.operation = 'DIFFERENCE'
        c.hide_render = True
        c.hide_viewport = True
    # Kapının ardında loş geçit ve uçta küçük pencere ışığı.
    kit.box('geçit-taban', (3.6, 14, 0.1), (door_x, BACK_Y + 7.5, -0.05), m['floor'])
    kit.box('geçit-sol', (0.4, 14, 8), (door_x - 2.0, BACK_Y + 7.5, 4), m['wall'])
    kit.box('geçit-sağ', (0.4, 14, 8), (door_x + 2.0, BACK_Y + 7.5, 4), m['wall'])
    kit.box('geçit-tavan', (4.4, 14, 0.4), (door_x, BACK_Y + 7.5, 7.9), m['wall'])
    kit.box('geçit-uç', (4.4, 0.4, 8), (door_x, BACK_Y + 14.5, 4), m['wall'])
    far = kit.box('uzak-pencere', (1.4, 0.05, 3.2), (door_x, BACK_Y + 14.25, 3.4),
                  kit.emission('uzak-ışık', (0.7, 0.78, 0.92), 6.0))
    far.visible_shadow = False
    kit.box('zemin', (HALL_W + 2, BACK_Y + 14, 0.2), (0, (BACK_Y - 14) / 2 + 2, -0.1), m['floor'])
    # Çatı: bütün yapıyı kapatır. Yan neflerin üstü açıktı; güneş tavan arasından girip ana
    # tavanın altındaki aralıktan sol sütunlara ve duvara ışık lekesi düşürüyordu.
    kit.box('çatı', (HALL_W + 4, BACK_Y + 30, 0.6), (0, (BACK_Y + 30) / 2 - 10, CEIL_Z + 1.9), m['wall'])


def carpet(m):
    """Kırmızı kadife yolluk: halının ortası koridor, kürsünün basamaklarından yukarı çıkar."""
    w = 3.2
    # Profil: zemin boyunca, basamaklar, kürsü üstü (y, z).
    pts = [(-6.0, 0.012)]
    steps, rise, run = 7, 0.19, 0.42
    y = DAIS_Y - steps * run
    pts.append((y, 0.012))
    for k in range(steps):
        pts.append((y, (k + 1) * rise + 0.012))
        y += run
        pts.append((y, (k + 1) * rise + 0.012))
    pts.append((DAIS_Y + 4.6, steps * rise + 0.012))
    verts, faces, uvs = [], [], []
    acc = 0.0
    for i, (yy, zz) in enumerate(pts):
        if i:
            acc += math.hypot(yy - pts[i - 1][0], zz - pts[i - 1][1])
        for x in (-w / 2, w / 2):
            verts.append((x, yy, zz))
            uvs.append(((x + w / 2) / w, acc / w))
    for i in range(len(pts) - 1):
        a = 2 * i
        faces.append((a, a + 1, a + 3, a + 2))
    mat = bpy.data.materials.new('halı')
    mat.use_nodes = True
    nt = mat.node_tree
    p = kit.principled(mat)
    tc = kit.node(nt, 'ShaderNodeTexCoord')
    sep = kit.node(nt, 'ShaderNodeSeparateXYZ')
    kit.link(nt, tc.outputs['UV'], sep.inputs['Vector'])
    # Kenarda iki yaldız şerit: |u-0.5| ∈ (0.40, 0.43) ve (0.45, 0.47).
    d = kit.node(nt, 'ShaderNodeMath', operation='SUBTRACT')
    kit.link(nt, sep.outputs['X'], d.inputs[0])
    d.inputs[1].default_value = 0.5
    ab = kit.node(nt, 'ShaderNodeMath', operation='ABSOLUTE')
    kit.link(nt, d.outputs[0], ab.inputs[0])
    stripe = kit.node(nt, 'ShaderNodeFloatCurve')
    c = stripe.mapping.curves[0]
    for pt, v in ((0.0, 0.0), (0.395, 0.0), (0.40, 1.0), (0.43, 1.0), (0.435, 0.0), (0.448, 0.0), (0.452, 1.0),
                  (0.468, 1.0), (0.472, 0.0), (0.5, 0.0)):
        c.points.new(pt, v)
    stripe.mapping.update()
    kit.link(nt, ab.outputs[0], stripe.inputs['Value'])
    mix = kit.node(nt, 'ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.inputs['A'].default_value = (0.1, 0.008, 0.012, 1)
    mix.inputs['B'].default_value = (0.42, 0.27, 0.09, 1)
    kit.link(nt, stripe.outputs['Value'], mix.inputs['Factor'])
    kit.link(nt, mix.outputs['Result'], p.inputs['Base Color'])
    kit.pin(p, 'Roughness', 0.8)
    # Halıya salonun boyundan sıyırarak bakılıyor: beyaz tüy ışıltısı onu griye çeviriyordu.
    kit.pin(p, ['Sheen Weight', 'Sheen'], 0.35)
    kit.pin(p, 'Sheen Roughness', 0.4)
    kit.pin(p, 'Sheen Tint', (0.7, 0.12, 0.1, 1))
    met = kit.map_range(nt, stripe.outputs['Value'], 0, 1, 0, 0.7)
    kit.link(nt, met, p.inputs['Metallic'])
    kit.bump(mat, scale=180.0, strength=0.12)
    o = kit.mesh_object('halı', verts, faces, mat, smooth=False, uvs=uvs)
    s = o.modifiers.new('kalınlık', 'SOLIDIFY')
    s.thickness = 0.015
    return o


def dais(m):
    steps, rise, run = 7, 0.19, 0.42
    w = 12.0
    y = DAIS_Y - steps * run
    for k in range(steps):
        kit.box('basamak', (w - k * 0.3, (steps - k) * run + 9.0, rise), (0, y + k * run + ((steps - k) * run + 9.0) / 2 - 0.0,
                                                                           rise * (k + 0.5)), m['ped'], bevel=0.015)
    # Kürsünün kenarında yaldız şerit.
    kit.box('kürsü-şerit', (w - 2.0, 0.06, 0.05), (0, DAIS_Y - 0.03, steps * rise + 0.02), m['gold'])


DAIS_TOP = 7 * 0.19


def throne(m):
    """Boş taht: yüksek sırtlı yaldız çerçeve, mavi kadife; tepede taç biçimli tepelik."""
    z0 = DAIS_TOP
    x, y = 0.0, DAIS_Y + 3.4
    s = 1.3
    g, v = m['gold'], m['velvet_blue']
    kit.box('taht-oturak', (1.5 * s, 1.2 * s, 0.18 * s), (x, y, z0 + 0.62 * s), g, bevel=0.03)
    kit.box('taht-minder', (1.32 * s, 1.05 * s, 0.16 * s), (x, y - 0.03, z0 + 0.78 * s), v, bevel=0.05)
    kit.box('taht-etek', (1.4 * s, 1.1 * s, 0.32 * s), (x, y, z0 + 0.42 * s), g, bevel=0.02)
    for dx in (-0.66, 0.66):
        for dy in (-0.5, 0.5):
            kit.lathe('taht-ayak', [(0.0, 0), (0.09 * s, 0), (0.07 * s, 0.12 * s), (0.1 * s, 0.25 * s), (0.06 * s, 0.42 * s),
                                    (0.08 * s, 0.56 * s), (0.0, 0.56 * s)], (x + dx * s, y + dy * s, z0), g, steps=24)
    kit.box('taht-sırt', (1.5 * s, 0.2 * s, 2.6 * s), (x, y + 0.58 * s, z0 + 2.0 * s), g, bevel=0.05)
    kit.box('taht-sırt-kadife', (1.12 * s, 0.05, 1.95 * s), (x, y + 0.45 * s, z0 + 1.9 * s), v, bevel=0.04)
    # Sırttaki kadifenin ortasında yaldız kartuş: düz kadife kadrajda kara bir delik gibiydi.
    bpy.ops.mesh.primitive_torus_add(major_radius=0.26 * s, minor_radius=0.025 * s, major_segments=40, minor_segments=8,
                                     location=(x, y + 0.42 * s, z0 + 2.35 * s), rotation=(math.pi / 2, 0, 0))
    ring = kit.active()
    ring.scale = (0.8, 1.0, 1.0)
    bpy.ops.object.shade_smooth()
    kit.assign(ring, g)
    kit.lathe('kartuş-taç', [(0.0, 0), (0.12 * s, 0), (0.13 * s, 0.05 * s), (0.08 * s, 0.14 * s), (0.11 * s, 0.2 * s), (0.0, 0.24 * s)],
              (x, y + 0.42 * s, z0 + 2.26 * s), g, steps=16).scale = (1.0, 0.3, 1.0)
    outline = []
    for k in range(25):
        a = math.pi * k / 24
        r = 0.78 * s * (1 + 0.06 * math.cos(6 * a))
        outline.append((x + r * math.cos(a), y + 0.58 * s, z0 + 3.28 * s + 0.62 * r * math.sin(a)))
    crest = kit.mesh_object('taht-tepe', outline, [tuple(range(len(outline)))], g, smooth=False)
    sol = crest.modifiers.new('kalınlık', 'SOLIDIFY')
    sol.thickness = 0.12 * s
    sol.offset = 0.0
    bev = crest.modifiers.new('pah', 'BEVEL')
    bev.width = 0.02
    bev.segments = 2
    kit.sphere('taht-küre', 0.11 * s, (x, y + 0.58 * s, z0 + 3.82 * s), g)
    kit.box('taht-haç-d', (0.04 * s, 0.04 * s, 0.26 * s), (x, y + 0.58 * s, z0 + 4.03 * s), g)
    kit.box('taht-haç-y', (0.16 * s, 0.04 * s, 0.04 * s), (x, y + 0.58 * s, z0 + 4.06 * s), g)
    for dx in (-0.72, 0.72):
        kit.box('taht-kol', (0.18 * s, 1.15 * s, 0.13 * s), (x + dx * s, y - 0.02, z0 + 1.34 * s), g, bevel=0.04)
        kit.lathe('taht-kol-ayak', [(0.0, 0), (0.07 * s, 0), (0.05 * s, 0.2 * s), (0.07 * s, 0.38 * s), (0.0, 0.5 * s)],
                  (x + dx * s, y - 0.5 * s, z0 + 0.8 * s), g, steps=20)
        kit.sphere('taht-topuz', 0.1 * s, (x + dx * s, y - 0.6 * s, z0 + 1.45 * s), g)
        kit.sphere('taht-sırt-topuz', 0.11 * s, (x + dx * s * 1.02, y + 0.58 * s, z0 + 3.32 * s), g)


def tube(name, pts, radius, mat, smooth=True):
    """Noktalardan geçen yuvarlak kesitli boru (eğri + kalınlık): taç kemerleri, kordon."""
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = radius
    cu.bevel_resolution = 4
    cu.use_fill_caps = True
    sp = cu.splines.new('NURBS' if smooth else 'POLY')
    sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts):
        sp.points[i].co = (p[0], p[1], p[2], 1.0)
    if smooth:
        sp.use_endpoint_u = True
        sp.order_u = 4
    o = bpy.data.objects.new(name, cu)
    bpy.context.collection.objects.link(o)
    cu.materials.append(mat)
    return o


def curtain_arc(name, mat, c, rx, ry, t0, t1, top, bottom, pleats, depth, gather=None, gh=0.34, pull_max=0.86,
                nz=56, scallop=0.0):
    """Halkadan sarkan kadife: yay boyunca derin pliler. gather (açı) verilirse perde alttan gh
    yüksekliğinde o açıya toplanır (bağ), altında yeniden biraz açılıp zemine yayılır.
    scallop > 0 ise alt kenar dalgalı (saçak perdesi)."""
    nx = max(24, pleats * 8)
    verts, faces = [], []
    H = top - bottom
    q_tie = 1 - gh
    for j in range(nz + 1):
        q = j / nz
        if gather is None:
            pull = 0.0
        elif q <= q_tie:
            w = q / q_tie
            pull = pull_max * w * w * (3 - 2 * w)
        else:
            pull = pull_max - 0.3 * (q - q_tie) / (1 - q_tie)
        for i in range(nx + 1):
            u = i / nx
            t = t0 + (t1 - t0) * u
            te = t + ((gather - t) * pull if gather is not None else 0.0)
            # Toplanan bezde kıvrım derinleşir.
            d = depth * math.sin(u * pleats * 2 * math.pi) * (0.7 + 0.3 * q + 1.2 * pull)
            z = top - H * q
            if scallop:
                z = top - (H - scallop * abs(math.sin(u * pleats * math.pi))) * q
            r = 1.0 + 0.04 * pull
            verts.append((c[0] + (rx * r + d) * math.cos(te), c[1] + (ry * r + d) * math.sin(te), z))
    for j in range(nz):
        for i in range(nx):
            a = j * (nx + 1) + i
            faces.append((a, a + 1, a + nx + 2, a + nx + 1))
    o = kit.mesh_object(name, verts, faces, mat)
    sol = o.modifiers.new('kalınlık', 'SOLIDIFY')
    sol.thickness = 0.025
    sub = o.modifiers.new('yumuşak', 'SUBSURF')
    sub.levels = 1
    sub.render_levels = 1
    return o


def crown_band(mat, c, rx, ry, z0, z1, n=128):
    """Taç bandı: oval yaldız şerit; üstünde yaprak kabartması (voronoi yer değiştirme, işlenmiş)."""
    verts, faces = [], []
    rows = 6
    for j in range(rows + 1):
        z = z0 + (z1 - z0) * j / rows
        for i in range(n):
            t = 2 * math.pi * i / n
            verts.append((c[0] + rx * math.cos(t), c[1] + ry * math.sin(t), z))
    for j in range(rows):
        for i in range(n):
            a = j * n + i
            b = j * n + (i + 1) % n
            faces.append((a, b, b + n, a + n))
    o = kit.mesh_object('taç-bant', verts, faces, mat)
    sub = o.modifiers.new('ince', 'SUBSURF')
    sub.levels = 2
    sub.render_levels = 2
    tex = bpy.data.textures.new('taç-oyma', 'VORONOI')
    tex.noise_scale = 0.12
    d = o.modifiers.new('oyma', 'DISPLACE')
    d.texture = tex
    d.strength = 0.06
    d.mid_level = 0.5
    sol = o.modifiers.new('kalınlık', 'SOLIDIFY')
    sol.thickness = 0.05
    kit.bake_modifiers(o)
    return o


def canopy(m):
    """Taç biçimli sayvan: tahtın üstünde yaldız oval taç halkası, halkadan tepede küre ve haça
    yükselen kemerler; halkadan arkaya kadife perde düşer, önde iki perde yanlara toplanıp
    yaldız kordonla bağlanır; halkanın altında dalgalı saçak ve püskül şeridi."""
    c = (0.0, DAIS_Y + 3.0)
    rx, ry = 3.2, 2.1
    z0 = DAIS_TOP
    top = 8.2
    g, v = m['gold'], m['velvet_blue']
    pi = math.pi
    # Arka perde: halkanın arka yarısı boyunca kesintisiz.
    curtain_arc('sayvan-arka', v, c, rx, ry, 0.0, pi, top - 0.2, z0, pleats=22, depth=0.09)
    # Ön perdeler: yanlara toplanır (açı halkanın yan noktasına doğru).
    curtain_arc('sayvan-sol', v, c, rx, ry, pi, pi * 1.36, top - 0.2, z0 - 0.02, pleats=8, depth=0.12, gather=pi * 1.02)
    curtain_arc('sayvan-sağ', v, c, rx, ry, pi * 1.64, pi * 2.0, top - 0.2, z0 - 0.02, pleats=8, depth=0.12, gather=pi * 1.98)
    # Saçak perdesi: önde ve yanlarda dalgalı kısa bez.
    curtain_arc('sayvan-saçak', v, c, rx * 1.04, ry * 1.04, pi * 0.85, pi * 2.15, top + 0.05, top - 0.85, pleats=14,
                depth=0.04, nz=12, scallop=0.35)
    # Püskül şeridi: saçağın dalgalı alt kenarı boyunca yaldız kordon.
    pts = []
    for k in range(97):
        u = k / 96
        t = pi * 0.85 + pi * 1.3 * u
        z = top - 0.85 + 0.35 * abs(math.sin(u * 14 * pi)) - 0.02
        pts.append((c[0] + rx * 1.06 * math.cos(t), c[1] + ry * 1.06 * math.sin(t), z))
    tube('saçak-kordon', pts, 0.035, g)
    # Taç halkası: kalın yaldız bant (eğri + kalınlık), üstünde süs dişleri.
    crown_band(g, c, rx * 1.1, ry * 1.1, top - 0.05, top + 0.55)
    ring = [(c[0] + rx * 1.12 * math.cos(2 * pi * k / 64), c[1] + ry * 1.12 * math.sin(2 * pi * k / 64), top - 0.05)
            for k in range(65)]
    tube('taç-halka', ring, 0.1, g, smooth=False)
    ring2 = [(c[0] + rx * 1.1 * math.cos(2 * pi * k / 64), c[1] + ry * 1.1 * math.sin(2 * pi * k / 64), top + 0.42)
             for k in range(65)]
    tube('taç-halka-üst', ring2, 0.07, g, smooth=False)
    for k in range(16):
        t = 2 * pi * k / 16
        kit.lathe('taç-dişi', [(0.0, 0), (0.16, 0), (0.07, 0.34), (0.14, 0.46), (0.05, 0.62), (0.0, 0.74)],
                  (c[0] + rx * 1.1 * math.cos(t), c[1] + ry * 1.1 * math.sin(t), top + 0.5), g, steps=12)
    # Kemerler: halkadan tepeye çeyrek eğriler, uçta küre ve haç.
    apex = top + 2.3
    for k in range(4):
        t = pi / 4 + k * pi / 2
        arc = []
        for s_ in range(13):
            w = s_ / 12
            r = 1.1 * math.cos(pi / 2 * w) ** 0.8
            arc.append((c[0] + rx * r * math.cos(t), c[1] + ry * r * math.sin(t),
                        top + 0.55 + (apex - top - 0.55) * math.sin(pi / 2 * w)))
        tube('taç-kemer', arc, 0.14, g)
        # Kemerin sırtında inci dizisi.
        for p_ in arc[1:-1:2]:
            kit.sphere('taç-inci', 0.07, p_, g, seg=12)
    kit.sphere('taç-küre', 0.3, (c[0], c[1], apex + 0.25), g)
    kit.box('taç-haç-d', (0.08, 0.08, 0.7), (c[0], c[1], apex + 0.85), g, bevel=0.01)
    kit.box('taç-haç-y', (0.42, 0.08, 0.08), (c[0], c[1], apex + 0.95), g, bevel=0.01)
    # Sayvanın içi: kadife tavan (halkanın içini kapatır).
    bpy.ops.mesh.primitive_circle_add(vertices=64, radius=1.0, fill_type='NGON', location=(c[0], c[1], top + 0.3))
    lid = kit.active()
    lid.scale = (rx * 1.1, ry * 1.1, 1)
    kit.assign(lid, v)
    # Bağ kordonları ve püsküller: toplanan perdelerin bel hizasında.
    tie_z = z0 + (top - 0.2 - z0) * 0.34
    for t in (pi * 1.02, pi * 1.98):
        px, py = c[0] + rx * 1.08 * math.cos(t), c[1] + ry * 1.08 * math.sin(t)
        side = 1 if t < pi * 1.5 else -1
        loop_pts = [(px + 0.17 * side * math.cos(a), py + 0.17 * math.sin(a) - 0.15, tie_z + 0.05 * math.sin(2 * a))
                    for a in [2 * pi * k / 16 for k in range(17)]]
        tube('bağ-kordon', loop_pts, 0.035, g)
        kit.lathe('püskül', [(0.0, 0), (0.05, 0), (0.12, -0.12), (0.13, -0.42), (0.06, -0.46), (0.0, -0.46)],
                  (px, py - 0.25, tie_z - 0.05), g, steps=20)


def candelabra(m, loc, scale=1.0, lit=False):
    """Ayaklı şamdan: üç ayaklı taban, burmalı gövde, yedi kol, beyaz mumlar (söndürülmüş)."""
    g = m['gold']
    x, y, z = loc
    s = scale
    tops = []
    kit.lathe('şamdan-gövde', [(0.0, 0), (0.34 * s, 0), (0.3 * s, 0.05 * s), (0.12 * s, 0.14 * s), (0.08 * s, 0.4 * s),
                               (0.12 * s, 0.48 * s), (0.06 * s, 0.6 * s), (0.05 * s, 1.5 * s), (0.1 * s, 1.56 * s),
                               (0.06 * s, 1.64 * s), (0.05 * s, 2.0 * s), (0.11 * s, 2.06 * s), (0.0, 2.1 * s)],
              (x, y, z), g, steps=32)
    arms = 6
    for k in range(arms):
        a = 2 * math.pi * k / arms
        r = 0.42 * s
        ca, sa = math.cos(a), math.sin(a)
        arm_pts = [(x + ca * 0.04 * s, y + sa * 0.04 * s, z + 1.84 * s),
                   (x + ca * 0.16 * s, y + sa * 0.16 * s, z + 1.76 * s),
                   (x + ca * 0.32 * s, y + sa * 0.32 * s, z + 1.8 * s),
                   (x + ca * r, y + sa * r, z + 1.9 * s),
                   (x + ca * r, y + sa * r, z + 2.0 * s)]
        tube('şamdan-kol', arm_pts, 0.014 * s, g)
        cx, cy = x + ca * r, y + sa * r
        kit.lathe('mumluk', [(0.0, 0), (0.05 * s, 0), (0.07 * s, 0.04 * s), (0.04 * s, 0.06 * s), (0.0, 0.06 * s)],
                  (cx, cy, z + 2.0 * s), g, steps=16)
        kit.cylinder('mum', 0.025 * s, 0.28 * s, (cx, cy, z + 2.2 * s), m['candle'], verts=16)
        tops.append((cx, cy, z + 2.34 * s))
    kit.cylinder('mum', 0.028 * s, 0.32 * s, (x, y, z + 2.26 * s), m['candle'], verts=16)
    tops.append((x, y, z + 2.42 * s))
    if not lit:
        return None
    return Candles(m, tops, s, (x, y, z + 2.45 * s))


FLAME = None


def flame_material():
    """Mum alevi: tabanı mavimsi, gövdesi sıcak beyaz-turuncu; ışıyan ve yarı saydam."""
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
    ramp.color_ramp.elements[0].color = (1.0, 0.45, 0.12, 1)
    e = ramp.color_ramp.elements.new(0.35)
    e.color = (1.0, 0.82, 0.5, 1)
    ramp.color_ramp.elements[-1].position = 1.0
    ramp.color_ramp.elements[-1].color = (1.0, 0.55, 0.18, 1)
    kit.link(nt, sep.outputs['Z'], ramp.inputs['Fac'])
    em = kit.node(nt, 'ShaderNodeEmission')
    em.inputs['Strength'].default_value = 40.0
    kit.link(nt, ramp.outputs['Color'], em.inputs['Color'])
    kit.link(nt, em.outputs[0], nt.nodes['Material Output'].inputs['Surface'])
    FLAME = mat
    return mat


class Candles:
    """Bir şamdanın yanan mumları: alev damlası + tek nokta ışık; titreme döngü periyodunda
    tam sayıda salınımın toplamıdır (dikişte sıçramaz)."""

    def __init__(self, m, tops, s, center):
        self.flames = []
        mat = flame_material()
        for i, (fx, fy, fz) in enumerate(tops):
            f = kit.lathe('alev', [(0.0, 0), (0.008 * s, 0.004 * s), (0.013 * s, 0.018 * s), (0.011 * s, 0.035 * s),
                                   (0.005 * s, 0.055 * s), (0.0, 0.07 * s)], (fx, fy, fz), mat, steps=12)
            f.visible_shadow = False
            self.flames.append(f)
        self.light = kit.light('mum-ışığı', 'POINT', center, 14.0 * s, color=(1.0, 0.56, 0.24), size=0.12)
        self.base = self.light.data.energy
        self.phase = rng.uniform(0, 6.28)

    def at(self, f):
        u = 2 * math.pi * (f % PERIOD) / PERIOD
        w = (0.06 * math.sin(7 * u + self.phase) + 0.04 * math.sin(19 * u + 2 * self.phase)
             + 0.03 * math.sin(41 * u + 3 * self.phase))
        self.light.data.energy = self.base * (1 + w)
        for i, fl in enumerate(self.flames):
            k = 1 + 0.12 * math.sin(23 * u + i * 1.7 + self.phase) + 0.06 * math.sin(53 * u + i)
            fl.scale = (1.0, 1.0, k)
            fl.rotation_euler = (0.06 * math.sin(11 * u + i), 0.06 * math.sin(13 * u + 2 * i), 0)


# ------------------------------------------------------------------ sancak ---

# Doku 1:2.7; bez büzgüyle %93 enine iner, boy 5.0 m → en 2.0 m.
BANNER = {'kind': 'hang', 'cols': 22, 'rows': 54, 'w': 2.0, 'h': 5.0, 'settle': 140, 'capture': 560,
          'seed': 7, 'quality': 8, 'mass': 0.35, 'tension': 25.0, 'compression': 6.0, 'shear': 8.0,
          'bending': 2.0, 'air': 3.0, 'gravity': 1.0, 'wind': 9.0, 'gust': 0.6, 'yaw': 12.0, 'swing': 25.0,
          'turb': 22.0, 'turb_size': 0.9, 'turb_speed': 0.5, 'gather': 0.87, 'pleats': 5, 'pleat_depth': 0.028}


def banners(m, mat, raw):
    """Katedral düzeni: sancaklar saçaklıktan salona uzanan direklerden sarkar, yüzleri salonun
    boyuna (kameraya) bakar; salon boyunca sıra sıra uzaklaşırlar. İlk denemede sütunların
    koridora bakan yüzündeydiler: salonun boyundan bakan kamera onları kenarından görüyordu."""
    loop = kit.make_loop(raw, PERIOD, fade=36)
    rod = m['gold_dark']
    actors = []
    W = BANNER['w']
    # Direkler saçaklığın 1.8 m altında: madalyon kadraja girsin (yüksekte yalnız düz ipek görünüyordu).
    z = ENT_Z - 1.8
    inner = COL_X - 0.75   # saçaklığın iç yüzü
    i = 0
    # İlk sütun çiftinde sancak yok: kadrajın sol üstü (logo) ve sağ üstü (bayrak seçici) sakin kalsın.
    for y in COL_Y[1:]:
        for side in (-1, 1):
            # Bezin yerel x'i 0..W; sol sırada saçaklıktan içeri, sağda içeriden saçaklığa.
            if side > 0 and y == COL_Y[1]:
                continue  # sağ üst köşe (seçici) sakin kalsın
            x0 = -inner if side < 0 else inner - W
            c = kit.Cloth(f'sancak-{i}', loop, BANNER, mat, (x0, y, z), offset=(i * 41) % PERIOD,
                          mirror=bool(i % 2), subsurf=2, thickness=0.004)
            actors.append(c)
            # Direk saçaklıktan çıkar, ucunda yaldız mızrak başı.
            cx = -inner + (W + 0.4) / 2 if side < 0 else inner - (W + 0.4) / 2
            kit.cylinder('sancak-direk', 0.04, W + 0.4, (cx, y, z + 0.04), rod, verts=16, rot=(0, math.pi / 2, 0))
            tip_x = -inner + W + 0.4 if side < 0 else inner - W - 0.4
            tip = kit.lathe('direk-ucu', [(0.0, 0), (0.06, 0), (0.08, 0.06), (0.03, 0.12), (0.06, 0.2), (0.0, 0.36)],
                            (tip_x, y, z + 0.04), m['gold'], steps=16)
            tip.rotation_euler = (0, math.pi / 2 * (1 if side < 0 else -1), 0)
            i += 1
    return actors


# ------------------------------------------------------------- ışık ve hava ---

SUN_DIR = Vector((-0.68, -0.28, -0.68)).normalized()   # sağdan, kameraya doğru ve aşağı


def lights_and_air():
    sc = bpy.context.scene
    world = sc.world
    nt = world.node_tree
    bg = nt.nodes['Background']
    sky = kit.node(nt, 'ShaderNodeTexSky')
    try:
        sky.sky_type = 'NISHITA'
    except TypeError:
        pass
    # Güneş yönü: ışığın geldiği yön (SUN_DIR'in tersi).
    d = -SUN_DIR
    for attr, value in (('sun_elevation', math.asin(d.z)), ('sun_rotation', math.atan2(d.x, d.y)),
                        ('altitude', 200.0), ('air_density', 1.6), ('dust_density', 2.5),
                        ('aerosol_density', 2.5), ('sun_disc', False)):
        try:
            setattr(sky, attr, value)
        except (AttributeError, TypeError):
            pass
    kit.link(nt, sky.outputs['Color'], bg.inputs['Color'])
    # Gök ışığı kısık, güneş güçlü: pusu her yerden aydınlatan gök huzmeleri siliyordu
    # (ikinci denemede salon griye boğulmuştu). Işık pencereden giren güneştir.
    bg.inputs['Strength'].default_value = 0.12
    sun = kit.light('güneş', 'SUN', (0, 0, 30), 18.0, color=(1.0, 0.97, 0.93), size=math.radians(0.6))
    sun.rotation_euler = SUN_DIR.to_track_quat('-Z', 'Y').to_euler()
    # Pencere portalları: gökyüzü ışığı pencerelerden örneklensin (gürültü).
    for y in WIN_Y:
        p = bpy.data.lights.new('portal', 'AREA')
        p.shape = 'RECTANGLE'
        p.size, p.size_y = WIN_TOP - SILL + 0.2, WIN_W + 0.2
        try:
            p.cycles.is_portal = True
        except AttributeError:
            p.is_portal = True
        po = bpy.data.objects.new('portal', p)
        bpy.context.collection.objects.link(po)
        # Portal içeri bakar (alan ışığı yerel -Z'ye ışır): Y ekseninde +90° → -X yönü;
        # yerel X dikeye döner (size = pencere boyu), yerel Y duvar boyunca (size_y = en).
        po.location = (HALL_W / 2 + 0.85, y, (SILL + WIN_TOP) / 2)
        po.rotation_euler = (0, math.pi / 2, 0)
    # Kürsünün üstünde zayıf sıcak dolgu (tahtın yaldızı gölgede ölmesin). Solda dolgu yok:
    # menü yazıları sol üçlüde, oranın karanlığı sahnenin kendisinden gelmeli.
    fill = kit.light('taht-dolgu', 'AREA', (0, DAIS_Y - 7, 7.5), 320.0, color=(1.0, 0.82, 0.6), size=5.0, volume=False)
    kit.aim(fill, (0, DAIS_Y + 3.4, 2.5))
    # Tahta düşen dar huzme: sağ duvarın tepesindeki yüksek pencereden (kadraj dışında) gelen
    # sabah güneşi. Konseptte tahtı ayıran şey bu ışıktı; salonun öbür huzmeleriyle aynı renk.
    # Ana tavanın altında: yan nefin tavan kirişi ışığı kesiyordu.
    beam = kit.light('taht-huzme', 'SPOT', (4.4, DAIS_Y - 2.0, 13.9), 9000.0, color=(1.0, 0.96, 0.9), size=0.25,
                     spot=math.radians(13), blend=0.35)
    kit.aim(beam, (0.0, DAIS_Y + 3.4, 1.6))
    if not OPT['novol']:
        # Tütsü pusu: salonu dolduran hacim; gürültüyle dalgalı ve yavaşça akan.
        vol = bpy.data.materials.new('pus')
        vol.use_nodes = True
        vt = vol.node_tree
        vt.nodes.remove(kit.principled(vol))
        pv = kit.node(vt, 'ShaderNodeVolumePrincipled')
        pv.inputs['Color'].default_value = (0.82, 0.86, 0.93, 1)
        pv.inputs['Anisotropy'].default_value = 0.62
        tc = kit.node(vt, 'ShaderNodeTexCoord')
        mp = kit.node(vt, 'ShaderNodeMapping')
        kit.link(vt, tc.outputs['Object'], mp.inputs['Vector'])
        n = kit.node(vt, 'ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = 0.16
        n.inputs['Detail'].default_value = 2.0
        kit.link(vt, mp.outputs['Vector'], n.inputs['Vector'])
        dens = kit.map_range(vt, n.outputs['Fac'], 0.3, 0.7, 0.008, 0.032)
        kit.link(vt, dens, pv.inputs['Density'])
        kit.link(vt, pv.outputs['Volume'], vt.nodes['Material Output'].inputs['Volume'])
        box = kit.box('pus', (HALL_W - 0.2, BACK_Y + 5.5, CEIL_Z), (0, (BACK_Y - 6.5) / 2 + 0.5, CEIL_Z / 2), vol)
        box.visible_shadow = False
        # Pus salonun boyu boyunca ağır akar: döngü boyunca bir dalga boyu (erime dikişi örter).
        loc = mp.inputs['Location']
        for f in (0, PERIOD + FADE):
            loc.default_value = (0.0, 0.0, 0.0) if f == 0 else (0.0, -3.2 * (PERIOD + FADE) / PERIOD, 0.6)
            loc.keyframe_insert('default_value', frame=f)
        bpy.context.scene.cycles.volume_step_rate = 4.0
        try:
            bpy.context.scene.cycles.volume_max_steps = 256
        except AttributeError:
            pass


# ------------------------------------------------------------------ kamera ---

def camera():
    # Odak 16 m: yakın sütun ve şamdan hafif yumuşar, taht keskin (f/2.8, 24 mm).
    cam = kit.camera(lens=24, fstop=2.8, focus=16.0, clip=(0.1, 300))
    base = Vector((-1.6, -2.5, 1.7))
    fwd = Vector((0.0, 1.0, 0.0))
    # Bakış tahtın solundan geçer ve hafif yukarı kalkar: taht kadrajın ~%60'ına, sol üçlü
    # sütun sırasına, üst bant kasetli tavana düşer.
    tgt = Vector((-5.0, DAIS_Y, 5.2))

    def pos(u):
        # 1.6 m'lik itiş menü için hızlıydı ve sağ üst köşeye pencere sokuyordu.
        return base + fwd * kit.drift(u, 1.0) + Vector((kit.drift(u, 0.2, 0.25) - 0.1, 0, kit.drift(u, 0.05)))

    def target(u):
        return tgt + Vector((kit.drift(u, -0.5), 0, kit.drift(u, -0.12)))

    kit.orbit_camera(cam, PERIOD, range(0, PERIOD + FADE), pos, target)
    return cam


def main():
    sc = kit.setup(OPT, exposure=0.35, bounces=(10, 4, 4, 8, 0))
    # Bez simülasyonu boş sahnede (her karede bütün sahne değerlendirilir); önbellekten gelir.
    raw = kit.simulate_cloth(BANNER)
    m = materials()
    walls(m)
    colonnade(m)
    entablature(m)
    coffered_ceiling(m)
    dais(m)
    carpet(m)
    throne(m)
    canopy(m)
    lights = []
    for side in (-1, 1):
        # Tahtın yanındaki dört şamdanda mumlar yanar (nöbet): uzak kürsüye sıcak odak.
        lights.append(candelabra(m, (side * 3.0, DAIS_Y - 3.6, 0.0), scale=1.05, lit=True))
        lights.append(candelabra(m, (side * 4.1, DAIS_Y + 0.8, DAIS_TOP), scale=0.95, lit=True))
    for y in (COL_Y[0] + 3.2, COL_Y[1] + 3.2):
        candelabra(m, (-COL_X + 1.6, y, 0.0), scale=1.1)
    actors = banners(m, banner_material(), raw)
    lights_and_air()
    camera()
    sc.frame_start, sc.frame_end = 0, PERIOD + FADE - 1

    def per_frame(f):
        for a in actors + lights:
            a.at(f)

    kit.render(sc, OPT, PERIOD, FADE, per_frame)


main()
