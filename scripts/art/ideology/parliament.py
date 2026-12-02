"""Liberaller: ulusal meclisin boş genel kurul salonu, ikindi (Kerem 2026-11-29, konsept A).

Yarım daire (hemisiklon) sıralar: koyu ceviz kürsü sıraları, kehribar deri koltuklar,
basamak basamak yükselen sıralar; arka duvarda başkanlık kürsüsü ve meşale-tüy kalem amblemli
üç kehribar ipek sancak. Üstte demir kaburgalı cam kubbe; ikindi güneşi kubbeden süzülüp tozda
huzme olur ve kürsüye düşer. Kamera sol üst galeride, korkuluğun arkasından aşağı bakar.

Kadraj kuralı: sol üçlü galerinin gölgedeki korkuluğu ve karanlık sıralar; en parlak ışık ve
kürsü sağ ortada; sağ üst kubbenin gölgedeki kasnağı (ideoloji seçicisi orada).

Hareket: kamera galeri boyunca yavaşça kayar (gerçek döngü), sancaklar salınır, toz akar.

    blender -b -P scripts/art/ideology/parliament.py -- --out .shots/ideology/parliament/prev \
        --res 960 540 --samples 48 --still 0
"""
import math
import os
import sys

import bpy
import bmesh
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit  # noqa: E402

OPT = kit.args({'out': os.path.join(kit.ROOT, '.shots', 'ideology', 'parliament', 'anim'), 'samples': 128})
PERIOD = 240
FADE = 24
rng = kit.seeded(1910)
TEX = os.path.join(kit.ROOT, 'assets', 'incoming', 'ideoloji')
pi = math.pi

# Yerleşim (metre): kürsü merkezde (0, 0), sıralar önünde (y < 0), arka duvar y = +3.
T0, T1 = math.radians(196), math.radians(344)      # sıraların yayı
AISLES = [math.radians(a) for a in (232, 270, 308)]  # ışınsal geçitler
ROWS = 8
R0, DR, DZ = 6.2, 1.3, 0.44                          # ilk sıra yarıçapı, sıra adımı, basamak
WALL_R = 20.5                                         # dış duvar
GAL_R, GAL_Z = 17.6, 7.4                              # galeri korkuluğu ve döşemesi
BACK_Y = 3.0
# Tavan alçak, kubbe kuyunun üstünde: kamera sağ galeriden hafif aşağı bakarken kubbenin camı
# kadrajın üst ortasına girsin (14 m'lik tavanda kubbe tamamen kadraj dışındaydı).
CEIL_Z = 11.5
DOME_C = (0.0, -4.0)
DOME_R = 7.0
DOME_Z = 12.6                                         # kubbenin oturduğu kasnak tepesi


def row_r(k):
    return R0 + DR * k


def row_z(k):
    return DZ * k


# ------------------------------------------------------------------ malzeme ---

def materials():
    m = {}
    m['walnut'] = kit.wood('ceviz', tint=(0.12, 0.05, 0.022), scale=5.0, rough=0.3, coat=0.5)
    m['walnut_dark'] = kit.wood('ceviz-koyu', tint=(0.06, 0.026, 0.013), scale=4.0, rough=0.35, coat=0.4)
    m['leather'] = kit.material('deri', base=(0.36, 0.15, 0.045), rough=0.42, coat=0.25, coat_rough=0.2)
    kit.color_variation(m['leather'], (0.36, 0.15, 0.045), spread=0.25, scale=9.0)
    kit.bump(m['leather'], scale=40.0, strength=0.15)
    m['brass'] = kit.brass('pirinç')
    m['gold'] = kit.gold('yaldız', base=(0.78, 0.55, 0.24), rough=(0.22, 0.42))
    m['stone'] = kit.stone('taş', (0.26, 0.22, 0.17), rough=(0.5, 0.8), scale=1.4, spread=0.2, bump_strength=0.06)
    m['stone_dark'] = kit.stone('taş-koyu', (0.2, 0.16, 0.12), rough=(0.5, 0.8), scale=1.4, spread=0.2)
    m['iron'] = kit.iron('demir', base=(0.05, 0.045, 0.04))
    m['column'] = kit.marble('sütun-mermer', base=(0.3, 0.26, 0.2), vein=(0.42, 0.37, 0.3), rough=0.25, scale=0.9)
    m['panel'] = kit.marble('pano-mermer', base=(0.07, 0.05, 0.035), vein=(0.18, 0.13, 0.08), rough=0.2, scale=1.3)
    m['glass'] = kit.material('kubbe-camı', base=(0.9, 0.78, 0.55), rough=0.3, transmission=1.0, ior=1.45)
    m['paper'] = kit.material('kâğıt', base=(0.8, 0.75, 0.62), rough=0.8, sss=0.1)
    m['carpet'] = carpet_material()
    m['bulb'] = kit.emission('ampul', (1.0, 0.7, 0.4), 18.0)
    return m


def carpet_material():
    """Kürsü önündeki halı: koyu bordo zemin, kehribar desen (bükülmüş dalga + voronoi)."""
    mat = bpy.data.materials.new('halı')
    mat.use_nodes = True
    nt = mat.node_tree
    p = kit.principled(mat)
    tc = kit.node(nt, 'ShaderNodeTexCoord')
    vor = kit.node(nt, 'ShaderNodeTexVoronoi')
    vor.inputs['Scale'].default_value = 2.6
    kit.link(nt, tc.outputs['Object'], vor.inputs['Vector'])
    wave = kit.node(nt, 'ShaderNodeTexWave')
    wave.inputs['Scale'].default_value = 5.0
    wave.inputs['Distortion'].default_value = 9.0
    kit.link(nt, tc.outputs['Object'], wave.inputs['Vector'])
    mul = kit.node(nt, 'ShaderNodeMath', operation='MULTIPLY')
    kit.link(nt, vor.outputs['Distance'], mul.inputs[0])
    kit.link(nt, wave.outputs['Fac'], mul.inputs[1])
    ramp = kit.node(nt, 'ShaderNodeValToRGB')
    # Desen kısık: tam çözünürlükte yüksek kontrastlı dalga zebra çizgisi gibi okunuyordu.
    ramp.color_ramp.elements[0].position = 0.2
    ramp.color_ramp.elements[0].color = (0.085, 0.02, 0.015, 1)
    ramp.color_ramp.elements[1].position = 0.36
    ramp.color_ramp.elements[1].color = (0.2, 0.09, 0.035, 1)
    kit.link(nt, mul.outputs[0], ramp.inputs['Fac'])
    kit.link(nt, ramp.outputs['Color'], p.inputs['Base Color'])
    kit.pin(p, 'Roughness', 0.85)
    kit.pin(p, ['Sheen Weight', 'Sheen'], 0.3)
    kit.pin(p, 'Sheen Tint', (0.7, 0.4, 0.2, 1))
    kit.bump(mat, scale=220.0, strength=0.15)
    return mat


def banner_material():
    return kit.flag_material('sancak-kehribar', os.path.join(TEX, 'sancak-liberal-uzun.webp'),
                             translucency=0.2, sheen=0.6, alpha=True)


# ------------------------------------------------------------------ sıralar ---

def in_aisle(t, half=0.9):
    for a in AISLES:
        if abs(t - a) * row_r(4) < half:
            return True
    return False


def tiers(m):
    """Basamaklı sıra döşemeleri, rıhtlar, kavisli kürsü sıraları ve koltuklar."""
    chair = chair_proto(m)
    count = 0
    for k in range(ROWS):
        r, z = row_r(k), row_z(k)
        # Döşeme ve rıht (dışa doğru sonraki sıraya kadar).
        floor_prof = [(-0.65, 0.0), (DR - 0.65, 0.0)]
        o = kit.arc_profile(f'sıra-döşeme-{k}', [(-0.65, 0.0), (DR - 0.65, 0.0), (DR - 0.65, -DZ - 0.02), (-0.65, -DZ - 0.02)],
                            r, T0 - 0.06, T1 + 0.06, z, m['carpet'] if k == 0 else m['walnut_dark'], n=160, closed=True)
        kit.arc_profile(f'rıht-{k}', [(-0.66, -DZ), (-0.66, 0.0)], r, T0 - 0.06, T1 + 0.06, z, m['walnut'], n=160)
        # Kürsü sırası: geçitlerde kesilir (her bölüm ayrı yay).
        cuts = [T0] + sorted(AISLES) + [T1]
        for i in range(len(cuts) - 1):
            a0 = cuts[i] + (0.55 / r if i > 0 else 0)
            a1 = cuts[i + 1] - (0.55 / r if i < len(cuts) - 2 else 0)
            desk = [(-0.28, 0.0), (-0.28, 0.72), (-0.33, 0.74), (-0.33, 0.79), (0.26, 0.84), (0.26, 0.78), (0.2, 0.76), (0.2, 0.0)]
            kit.arc_profile(f'sıra-{k}-{i}', desk, r - 0.42, a0, a1, z, m['walnut'], n=48, closed=True)
            # Koltuklar: yay boyunca 0.74 m arayla, merkeze bakar.
            arc_len = (a1 - a0) * (r + 0.2)
            n = int(arc_len / 0.74)
            for j in range(n):
                t = a0 + (a1 - a0) * (j + 0.5) / n
                x, y = (r + 0.18) * math.cos(t), (r + 0.18) * math.sin(t)
                kit.instance(chair, 'koltuk', (x, y, z), rot=(0, 0, t - pi / 2 + rng.uniform(-0.06, 0.06)))
                count += 1
                # Kimi sırada açık kalmış kâğıtlar.
                if rng.random() < 0.18:
                    px, py = (r - 0.4) * math.cos(t), (r - 0.4) * math.sin(t)
                    paper(m, (px, py, z + 0.835), t + rng.uniform(-0.5, 0.5))
    bpy.data.objects.remove(chair)
    kit.log('koltuk', count)
    # Kuyunun zemini (kürsü önü) ve geçit merdivenleri.
    bpy.ops.mesh.primitive_circle_add(vertices=96, radius=R0 - 0.6, fill_type='NGON', location=(0, 0, 0.0))
    well = kit.active()
    kit.assign(well, m['carpet'])
    for a in AISLES:
        for k in range(1, ROWS):
            r, z = row_r(k), row_z(k)
            st = kit.box('geçit-basamak', (0.34, 1.1, DZ / 2), (0, 0, 0), m['walnut_dark'], bevel=0.01)
            st.location = ((r - 0.65 - 0.17) * math.cos(a), (r - 0.65 - 0.17) * math.sin(a), z - DZ * 0.75)
            st.rotation_euler = (0, 0, a)


def chair_proto(m):
    """Kürsü koltuğu: deri oturak ve sırt, ceviz çerçeve, kollar; önü yerel -Y."""
    L, W = 0, 1
    parts = [
        ((0.5, 0.44, 0.3), (0, 0.02, 0.17), W),
        ((0.56, 0.5, 0.13), (0, 0.0, 0.4), L),
        ((0.62, 0.09, 0.7), (0, 0.29, 0.75), W),
        ((0.54, 0.1, 0.58), (0, 0.23, 0.78), L),
        ((0.07, 0.52, 0.07), (0.31, 0.02, 0.66), W),
        ((0.07, 0.52, 0.07), (-0.31, 0.02, 0.66), W),
        ((0.06, 0.06, 0.24), (0.31, -0.2, 0.53), W),
        ((0.06, 0.06, 0.24), (-0.31, -0.2, 0.53), W),
    ]
    o = kit.joined_boxes('koltuk', parts, [m['leather'], m['walnut']], bevel=0.02)
    sub = o.modifiers.new('yumuşak', 'SUBSURF')
    sub.levels = 1
    sub.render_levels = 1
    for p in o.data.polygons:
        p.use_smooth = True
    kit.bake_modifiers(o)
    return o


def paper(m, loc, rot, w=0.21, h=0.297):
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=6, y_subdivisions=8, size=1, location=loc)
    o = kit.active()
    o.name = 'kâğıt'
    o.scale = (w, h, 1)
    o.rotation_euler = (0, 0, rot)
    kit.assign(o, m['paper'])
    return o


# ---------------------------------------------------------------- duvarlar ---

def walls(m):
    # Dış kavisli duvar: altta ceviz lambri, üstte taş; pilastrlar.
    # Yay arka duvarın arkasına kadar sürer: uçlarda kalan aralıktan gök ışığı sızıyordu.
    kit.arc_profile('dış-duvar', [(0.0, 0.0), (0.0, CEIL_Z + 0.5)], WALL_R, pi - 0.2, 2 * pi + 0.2, -DZ, m['stone'], n=160)
    kit.arc_profile('lambri', [(-0.05, 0.0), (-0.05, 3.6), (-0.12, 3.7), (-0.12, 3.85), (0.0, 3.9)], WALL_R, pi - 0.2,
                    2 * pi + 0.2, 0.0, m['walnut_dark'], n=160)
    for k in range(17):
        t = pi + pi * k / 16
        x, y = (WALL_R - 0.25) * math.cos(t), (WALL_R - 0.25) * math.sin(t)
        p = kit.box('pilastr', (0.9, 0.5, CEIL_Z), (x, y, CEIL_Z / 2), m['stone'], bevel=0.02)
        p.rotation_euler = (0, 0, t - pi / 2)
    # Arka (çap) duvar: başkanlık kürsüsünün arkası.
    kit.box('arka-duvar', (2 * WALL_R + 2, 0.6, CEIL_Z + 0.5), (0, BACK_Y + 0.3, (CEIL_Z + 0.5) / 2), m['stone'])
    kit.box('arka-lambri', (2 * WALL_R, 0.15, 3.9), (0, BACK_Y - 0.05, 1.95), m['walnut_dark'])
    kit.box('arka-korniş', (2 * WALL_R, 0.6, 0.45), (0, BACK_Y - 0.25, 10.75), m['stone'], bevel=0.05)
    kit.box('arka-korniş-yaldız', (2 * WALL_R, 0.62, 0.06), (0, BACK_Y - 0.26, 10.48), m['gold'])
    cols = (-15.0, -11.0, -7.4, -2.6, 2.6, 7.4, 11.0, 15.0)
    # Sütun aralarında gömme panolar: koyu mermer, yaldız çıta (düz sıva ucuz duruyordu).
    for a, b in zip(cols[:-1], cols[1:]):
        w = b - a - 1.6
        kit.box('arka-pano', (w, 0.08, 4.6), ((a + b) / 2, BACK_Y - 0.02, 6.8), m['panel'], bevel=0.01)
        for dz in (4.5, 9.1):
            kit.box('pano-çıta', (w + 0.12, 0.1, 0.06), ((a + b) / 2, BACK_Y - 0.05, dz), m['gold'])
        for dx in (-w / 2, w / 2):
            kit.box('pano-çıta', (0.06, 0.1, 4.66), ((a + b) / 2 + dx, BACK_Y - 0.05, 6.8), m['gold'])
    for x in cols:
        shaft = kit.fluted_shaft('arka-sütun', 0.4, 8.3, flutes=20, depth=0.025, mat=m['column'])
        shaft.location = (x, BACK_Y - 0.55, 1.0)
        kit.box('sütun-kaide', (1.1, 1.1, 1.0), (x, BACK_Y - 0.55, 0.5), m['stone_dark'], bevel=0.02)
        kit.lathe('sütun-başlık', [(0.0, 0), (0.42, 0), (0.48, 0.15), (0.6, 0.4), (0.68, 0.55), (0.0, 0.55)],
                  (x, BACK_Y - 0.55, 9.3), m['gold'], steps=48)
        kit.box('abakus', (1.5, 1.2, 0.18), (x, BACK_Y - 0.55, 9.94), m['stone'], bevel=0.02)
    # Tavan: kubbe açıklığı olan düz tavan (dairesel boşluk boolean).
    ceil = kit.box('tavan', (2 * WALL_R + 4, 2 * WALL_R + 4, 0.8), (0, -WALL_R / 2, CEIL_Z + 0.4), m['stone_dark'])
    hole = kit.cylinder('kubbe-açıklık', DOME_R, 3.0, (DOME_C[0], DOME_C[1], CEIL_Z + 0.4), None, verts=96, smooth=False)
    mod = ceil.modifiers.new('açıklık', 'BOOLEAN')
    mod.object = hole
    mod.operation = 'DIFFERENCE'
    hole.hide_render = True
    hole.hide_viewport = True
    # Zemin (galerinin altı ve arka).
    kit.box('zemin', (2 * WALL_R + 4, 2 * WALL_R + 8, 0.2), (0, -WALL_R / 2, -0.1 - DZ), m['walnut_dark'])


def gallery(m):
    """Galeri: duvar boyunca balkon döşemesi, önde tornalı korkuluk, altında ince demir sütunlar."""
    t0, t1 = pi * 1.0, pi * 2.0
    kit.arc_profile('galeri-döşeme', [(0.0, 0.0), (WALL_R - GAL_R, 0.0), (WALL_R - GAL_R, -0.45), (0.0, -0.45)],
                    GAL_R, t0, t1, GAL_Z, m['walnut_dark'], n=160, closed=True)
    kit.arc_profile('galeri-alın', [(-0.05, -0.45), (-0.05, 0.05)], GAL_R, t0, t1, GAL_Z, m['gold'], n=160)
    # Korkuluk: alt ve üst küpeşte + tornalı babalar.
    kit.arc_profile('küpeşte-alt', [(0.0, 0.0), (0.24, 0.0), (0.24, 0.12), (0.0, 0.12)], GAL_R + 0.1, t0, t1, GAL_Z,
                    m['walnut'], n=160, closed=True)
    kit.arc_profile('küpeşte-üst', [(-0.04, 0.0), (0.3, 0.0), (0.32, 0.08), (0.26, 0.14), (-0.02, 0.14), (-0.06, 0.08)],
                    GAL_R + 0.1, t0, t1, GAL_Z + 0.92, m['walnut'], n=160, closed=True)
    bal = kit.lathe('baba', [(0.0, 0), (0.05, 0), (0.05, 0.05), (0.03, 0.12), (0.065, 0.36), (0.03, 0.62), (0.04, 0.7),
                             (0.04, 0.8), (0.0, 0.8)], (0, 0, 0), m['walnut'], steps=12)
    n = int((t1 - t0) * GAL_R / 0.2)
    for i in range(n):
        t = t0 + (t1 - t0) * (i + 0.5) / n
        kit.instance(bal, 'baba', ((GAL_R + 0.22) * math.cos(t), (GAL_R + 0.22) * math.sin(t), GAL_Z + 0.12))
    bpy.data.objects.remove(bal)
    for k in range(13):
        t = t0 + (t1 - t0) * (k + 0.5) / 13
        kit.cylinder('galeri-sütun', 0.12, GAL_Z, ((GAL_R + 0.3) * math.cos(t), (GAL_R + 0.3) * math.sin(t), GAL_Z / 2),
                     m['iron'], verts=16)


def rostrum(m):
    """Başkanlık kürsüsü: yükseltilmiş platform, yüksek sırtlı başkan koltuğu, katip masası,
    hitap kürsüsü; masalarda pirinç lambalar ve kâğıtlar."""
    w = m['walnut']
    kit.box('başkanlık-platform', (7.0, 2.6, 1.2), (0, 1.5, 0.6), w, bevel=0.02)
    kit.box('başkanlık-ön', (7.2, 0.14, 1.3), (0, 0.16, 0.65), m['walnut_dark'], bevel=0.01)
    for x in (-3.0, -1.5, 0.0, 1.5, 3.0):
        kit.box('pano-çıta', (1.2, 0.04, 0.9), (x, 0.08, 0.62), w, bevel=0.01)
    # Başkan koltuğu.
    kit.box('başkan-oturak', (1.0, 0.9, 0.5), (0, 2.0, 1.45), m['leather'], bevel=0.04)
    kit.box('başkan-sırt', (1.1, 0.25, 2.4), (0, 2.45, 2.4), w, bevel=0.04)
    kit.box('başkan-sırt-deri', (0.86, 0.06, 1.7), (0, 2.31, 2.35), m['leather'], bevel=0.03)
    kit.lathe('başkan-tepe', [(0.0, 0), (0.5, 0), (0.42, 0.2), (0.2, 0.4), (0.0, 0.48)], (0, 2.45, 3.6), m['gold'], steps=24).scale = (1, 0.3, 1)
    # Başkanlık masası (platformun önünde).
    kit.box('başkanlık-masa', (4.4, 0.9, 0.08), (0, 1.05, 2.0), w, bevel=0.01)
    kit.box('başkanlık-masa-ön', (4.4, 0.08, 0.78), (0, 0.62, 1.6), m['walnut_dark'], bevel=0.01)
    # Katip masası (kuyuda) ve hitap kürsüsü.
    kit.box('katip-masa', (5.0, 1.3, 0.08), (0, -1.1, 0.8), w, bevel=0.01)
    kit.box('katip-masa-gövde', (4.8, 1.1, 0.76), (0, -1.1, 0.38), m['walnut_dark'], bevel=0.01)
    kit.box('hitap-kürsüsü', (1.1, 0.7, 1.15), (0, -2.6, 0.58), w, bevel=0.02)
    kit.box('hitap-eğik', (1.2, 0.75, 0.06), (0, -2.62, 1.2), w, bevel=0.01).rotation_euler = (math.radians(-14), 0, 0)
    for x in (-1.8, 1.8):
        lamp(m, (x, -1.0, 0.84))
    lamp(m, (-1.6, 1.1, 2.04))
    lamp(m, (1.6, 1.1, 2.04))
    for _ in range(9):
        paper(m, (rng.uniform(-2.2, 2.2), -1.1 + rng.uniform(-0.4, 0.4), 0.845), rng.uniform(-0.6, 0.6))
    ledger(m, (0.4, -1.05, 0.85), 0.2)


def lamp(m, loc):
    """Pirinç masa lambası: ağır taban, ince gövde, yarım küre abajur; içinde sıcak ampul."""
    x, y, z = loc
    kit.lathe('lamba-taban', [(0.0, 0), (0.12, 0), (0.12, 0.02), (0.06, 0.05), (0.02, 0.07), (0.0, 0.07)], (x, y, z), m['brass'], steps=24)
    kit.cylinder('lamba-gövde', 0.012, 0.42, (x, y, z + 0.27), m['brass'], verts=12)
    shade = kit.lathe('abajur', [(0.0, 0.16), (0.04, 0.155), (0.11, 0.1), (0.16, 0.02), (0.165, 0.0), (0.0, 0.0)],
                      (x, y, z + 0.4), m['brass'], steps=32, cap=False)
    s = shade.modifiers.new('kalınlık', 'SOLIDIFY')
    s.thickness = 0.004
    kit.sphere('ampul', 0.03, (x, y, z + 0.44), m['bulb'], seg=12)
    kit.light('lamba-ışığı', 'POINT', (x, y, z + 0.42), 6.0, color=(1.0, 0.68, 0.38), size=0.04)


def ledger(m, loc, rot):
    """Açık defter: iki hafif kıvrık sayfa, deri cilt."""
    x, y, z = loc
    kit.box('defter-cilt', (0.62, 0.42, 0.02), (x, y, z), m['leather'], bevel=0.005).rotation_euler = (0, 0, rot)
    for side in (-1, 1):
        bpy.ops.mesh.primitive_grid_add(x_subdivisions=12, y_subdivisions=8, size=1, location=(0, 0, 0))
        pg = kit.active()
        pg.scale = (0.29, 0.4, 1)
        bpy.ops.object.transform_apply(scale=True)
        for v in pg.data.vertices:
            u = (v.co.x / 0.29 + 0.5)
            v.co.z = 0.035 * math.sin(pi * u) ** 0.6 * (1 if True else 0)
        pg.location = (x + side * 0.15 * math.cos(rot), y + side * 0.15 * math.sin(rot), z + 0.012)
        pg.rotation_euler = (0, 0, rot)
        kit.assign(pg, m['paper'])


# ------------------------------------------------------------------- kubbe ---

def dome(m):
    """Kasnak (pencereli silindir) + demir kaburgalı cam kubbe + tepede fener."""
    cx, cy = DOME_C
    kit.arc_profile('kasnak', [(0.0, 0.0), (0.0, DOME_Z - CEIL_Z)], DOME_R, 0, 2 * pi, CEIL_Z, m['stone_dark'], n=128)
    kit.arc_profile('kasnak-korniş', [(0.0, 0.0), (-0.4, 0.0), (-0.4, 0.3), (0.0, 0.35)], DOME_R, 0, 2 * pi, DOME_Z - 0.3,
                    m['gold'], n=128, closed=True)
    for o in bpy.data.objects:
        if o.name.startswith(('kasnak',)):
            o.location = (cx, cy, 0)
    # Cam: yarım küre (gölge vermez; kaburgaların gölgesi huzmeyi çizer).
    bpy.ops.mesh.primitive_uv_sphere_add(segments=96, ring_count=48, radius=DOME_R, location=(cx, cy, DOME_Z))
    glass = kit.active()
    glass.name = 'kubbe-cam'
    bm = bmesh.new()
    bm.from_mesh(glass.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -0.01], context='VERTS')
    bm.to_mesh(glass.data)
    bm.free()
    bpy.ops.object.shade_smooth()
    kit.assign(glass, m['glass'])
    glass.visible_shadow = False
    # Meridyen kaburgalar ve paralel halkalar.
    for k in range(32):
        a = 2 * pi * k / 32
        pts = [(cx + DOME_R * math.cos(e) * math.cos(a), cy + DOME_R * math.cos(e) * math.sin(a), DOME_Z + DOME_R * math.sin(e))
               for e in [pi / 2 * j / 16 * 0.93 for j in range(17)]]
        kit.tube('kaburga', pts, 0.07 if k % 4 == 0 else 0.04, m['iron'])
    for e_deg in (8, 18, 30, 44, 60, 74):
        e = math.radians(e_deg)
        rr = DOME_R * math.cos(e)
        pts = [(cx + rr * math.cos(2 * pi * j / 96), cy + rr * math.sin(2 * pi * j / 96), DOME_Z + DOME_R * math.sin(e)) for j in range(97)]
        kit.tube('halka', pts, 0.05, m['iron'], smooth=False)
    # Fener: tepede küçük silindir pencere ve küre.
    ztop = DOME_Z + DOME_R * math.sin(pi / 2 * 0.93)
    kit.cylinder('fener', DOME_R * math.cos(pi / 2 * 0.93), 1.4, (cx, cy, ztop + 0.7), m['iron'], verts=32)
    kit.sphere('fener-küre', 0.4, (cx, cy, ztop + 1.7), m['gold'])


# ------------------------------------------------------------------ sancak ---

BANNER = {'kind': 'hang', 'cols': 22, 'rows': 52, 'w': 2.5, 'h': 5.5, 'settle': 140, 'capture': 560,
          'seed': 23, 'quality': 8, 'mass': 0.3, 'tension': 25.0, 'compression': 6.0, 'shear': 8.0,
          'bending': 2.0, 'air': 3.0, 'gravity': 1.0, 'wind': 8.0, 'gust': 0.6, 'yaw': 10.0, 'swing': 20.0,
          'turb': 18.0, 'turb_size': 0.9, 'turb_speed': 0.5, 'gather': 0.88, 'pleats': 5, 'pleat_depth': 0.026}


def banners(m, mat, raw):
    loop = kit.make_loop(raw, PERIOD, fade=36)
    actors = []
    W = BANNER['w']
    for i, x in enumerate((-5.0, 0.0, 5.0)):
        z = 10.1
        c = kit.Cloth(f'sancak-{i}', loop, BANNER, mat, (x - W / 2, BACK_Y - 0.45, z), offset=(i * 67) % PERIOD,
                      mirror=bool(i % 2), subsurf=2, thickness=0.004)
        actors.append(c)
        kit.cylinder('sancak-çubuk', 0.04, W + 0.3, (x, BACK_Y - 0.45, z + 0.04), m['brass'], verts=16, rot=(0, pi / 2, 0))
        for dx in (-1, 1):
            kit.sphere('çubuk-topuz', 0.07, (x + dx * (W / 2 + 0.16), BACK_Y - 0.45, z + 0.04), m['gold'])
    return actors


# ------------------------------------------------------------- ışık ve hava ---

SUN_DIR = Vector((0.34, 0.5, -0.8)).normalized()


def lights_and_air():
    sc = bpy.context.scene
    nt = sc.world.node_tree
    bg = nt.nodes['Background']
    sky = kit.node(nt, 'ShaderNodeTexSky')
    d = -SUN_DIR
    for attr, value in (('sky_type', 'NISHITA'), ('sun_elevation', math.asin(d.z)), ('sun_rotation', math.atan2(d.x, d.y)),
                        ('altitude', 300.0), ('air_density', 2.0), ('dust_density', 4.0), ('aerosol_density', 4.0),
                        ('sun_disc', False)):
        try:
            setattr(sky, attr, value)
        except (AttributeError, TypeError):
            pass
    kit.link(nt, sky.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 0.12
    sun = kit.light('güneş', 'SUN', (0, 0, 40), 14.0, color=(1.0, 0.82, 0.58), size=math.radians(0.6))
    sun.rotation_euler = SUN_DIR.to_track_quat('-Z', 'Y').to_euler()
    # Kubbe portalı: gök ışığı kubbe açıklığından örneklensin.
    p = bpy.data.lights.new('portal', 'AREA')
    p.shape = 'DISK'
    p.size = 2 * DOME_R
    try:
        p.cycles.is_portal = True
    except AttributeError:
        p.is_portal = True
    po = bpy.data.objects.new('portal', p)
    bpy.context.collection.objects.link(po)
    po.location = (DOME_C[0], DOME_C[1], CEIL_Z + 0.9)
    # Arka duvardaki sancakları alttan ılık dolgu (kürsü lambalarının yansıması).
    fill = kit.light('arka-dolgu', 'AREA', (0, -6.0, 3.0), 200.0, color=(1.0, 0.72, 0.42), size=6.0, volume=False)
    kit.aim(fill, (0, BACK_Y, 7.0))
    if not OPT['novol']:
        vol = bpy.data.materials.new('toz')
        vol.use_nodes = True
        vt = vol.node_tree
        vt.nodes.remove(kit.principled(vol))
        pv = kit.node(vt, 'ShaderNodeVolumePrincipled')
        pv.inputs['Color'].default_value = (0.95, 0.88, 0.78, 1)
        pv.inputs['Anisotropy'].default_value = 0.6
        tc = kit.node(vt, 'ShaderNodeTexCoord')
        mp = kit.node(vt, 'ShaderNodeMapping')
        kit.link(vt, tc.outputs['Object'], mp.inputs['Vector'])
        n = kit.node(vt, 'ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = 0.2
        n.inputs['Detail'].default_value = 2.0
        kit.link(vt, mp.outputs['Vector'], n.inputs['Vector'])
        kit.link(vt, kit.map_range(vt, n.outputs['Fac'], 0.3, 0.7, 0.01, 0.04), pv.inputs['Density'])
        kit.link(vt, pv.outputs['Volume'], vt.nodes['Material Output'].inputs['Volume'])
        box = kit.box('toz', (2 * WALL_R - 0.6, WALL_R + BACK_Y - 0.4, CEIL_Z - 0.2),
                      (0, (BACK_Y - WALL_R) / 2, (CEIL_Z - 0.2) / 2 - 0.4), vol)
        box.visible_shadow = False
        loc = mp.inputs['Location']
        for f in (0, PERIOD + FADE):
            loc.default_value = (0.0, 0.0, 0.0) if f == 0 else (1.6 * (PERIOD + FADE) / PERIOD, 0.0, 0.8)
            loc.keyframe_insert('default_value', frame=f)
        bpy.context.scene.cycles.volume_step_rate = 4.0


# ------------------------------------------------------------------ kamera ---

def camera():
    # Sağ galeri: sıralar sol altta kavis çizer, kürsü ve sancaklar sağ ortada (sol galeriden
    # bakınca kürsü menü sütununun altına düşüyordu).
    cam = kit.camera(lens=24, fstop=3.2, focus=17.0, clip=(0.1, 400))
    t = math.radians(318)
    base = Vector((18.4 * math.cos(t), 18.4 * math.sin(t), GAL_Z + 1.6))
    tgt = Vector((-1.6, -2.6, 6.2))
    side = Vector((-math.sin(t), math.cos(t), 0))  # galeri boyunca teğet

    def pos(u):
        return base + side * (kit.drift(u, 1.2) - 0.6)

    def target(u):
        return tgt + Vector((kit.drift(u, 0.6) - 0.3, 0, 0))

    kit.orbit_camera(cam, PERIOD, range(0, PERIOD + FADE), pos, target)
    return cam


def foreground(m):
    """Kameranın önündeki galeri korkuluğunun üstünde: açık defter, kâğıtlar, pirinç lamba."""
    t = math.radians(318)
    r = GAL_R + 0.25
    x, y = r * math.cos(t), r * math.sin(t)
    z = GAL_Z + 1.06
    lamp(m, (x + 0.9 * math.sin(t) - 0.2, y - 0.9 * math.cos(t) + 0.1, z))


def main():
    sc = kit.setup(OPT, exposure=0.2, bounces=(10, 4, 4, 8, 0))
    raw = kit.simulate_cloth(BANNER)
    m = materials()
    walls(m)
    gallery(m)
    tiers(m)
    rostrum(m)
    dome(m)
    # foreground(m): korkuluk kadrajın altında kaldı
    actors = banners(m, banner_material(), raw)
    lights_and_air()
    camera()
    sc.frame_start, sc.frame_end = 0, PERIOD + FADE - 1

    def per_frame(f):
        for a in actors:
            a.at(f)

    kit.render(sc, OPT, PERIOD, FADE, per_frame)


main()
