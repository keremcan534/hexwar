"""Ana menü sahnesi: kurmay odasında harita masası (Blender Cycles, 2026-11-29).

Kerem: "ana menüde blenderla bir sahne yapabilir miyiz ultra realistik?". Masadaki kabartma
maket oyunun KENDİ dünyasıdır (scripts/art/export-world-height.mjs: kıyılar, dağlar, ülke
sınırları aynı tohumdan); çevresi 1910'ların kurmay odası: ceviz masa, pirinç piyonlar ve
bayrakçıklar, pergel, cetvel, kâğıtlar, mürekkep hokkası, yeşil camlı banker lambası,
pencereden düşen loş sabah ışığı ve havada toz.

Neden bu sahne: prosedürel modelle gerçekçiliği en çok IŞIK ve MALZEME verir; kalabalık,
yüz, el ve şehir gibi elle modellenemeyecek şeyler yok. Maket oyunun dünyası olduğu için
sahne oyunun kendisini anlatır. Sol yarı (menü yazılarının altı) loş masa kenarıdır:
yazının okunurluğunu CSS karartması değil sahnenin kendi ışığı verir.

Kamera yavaş bir kayma yapar; video ileri-geri (ping-pong) birleştirilir, kaymanın hızı iki
uçta sıfır (kosinüs) olduğu için dönüş fark edilmez ve yalnız yarı uzunluk render edilir.

    blender -b -P scripts/art/menu_scene.py -- --data .shots/menu-data --out .shots/menu-render \
        [--res 1280 720] [--samples 96] [--frames 0 119] [--still 0]
"""
import math
import os
import random
import sys

import bpy
import bmesh
import numpy as np
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))


def args():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    opt = {'data': '.shots/menu-data', 'out': '.shots/menu-render', 'res': (1280, 720), 'samples': 96,
           'frames': (0, 95), 'still': None, 'volume': True}
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == '--data': opt['data'] = argv[i + 1]; i += 2
        elif a == '--out': opt['out'] = argv[i + 1]; i += 2
        elif a == '--res': opt['res'] = (int(argv[i + 1]), int(argv[i + 2])); i += 3
        elif a == '--samples': opt['samples'] = int(argv[i + 1]); i += 2
        elif a == '--frames': opt['frames'] = (int(argv[i + 1]), int(argv[i + 2])); i += 3
        elif a == '--still': opt['still'] = int(argv[i + 1]); i += 2
        elif a == '--no-volume': opt['volume'] = False; i += 1
        else: i += 1
    for k in ('data', 'out'):
        if not os.path.isabs(opt[k]):
            opt[k] = os.path.join(ROOT, opt[k])
    return opt


OPT = args()
FPS = 24
HALF = OPT['frames'][1] - OPT['frames'][0] + 1 if OPT['still'] is None else 96
rng = random.Random(1911)

# ----------------------------------------------------------------- yardımcı ---


def pin(node, names, value):
    """Principled girişleri sürümden sürüme ad değiştirdi: ilk bulunanı yaz."""
    for n in names if isinstance(names, (list, tuple)) else [names]:
        if n in node.inputs:
            node.inputs[n].default_value = value
            return node.inputs[n]
    return None


def material(name, base=(0.5, 0.5, 0.5), rough=0.5, metal=0.0, **kw):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    p = nt.nodes['Principled BSDF']
    pin(p, 'Base Color', (*base, 1))
    pin(p, 'Roughness', rough)
    pin(p, 'Metallic', metal)
    if 'coat' in kw:
        pin(p, ['Coat Weight', 'Clearcoat'], kw['coat'])
        pin(p, ['Coat Roughness', 'Clearcoat Roughness'], kw.get('coat_rough', 0.08))
    if 'transmission' in kw:
        pin(p, ['Transmission Weight', 'Transmission'], kw['transmission'])
        pin(p, 'IOR', kw.get('ior', 1.45))
    if 'sss' in kw:
        pin(p, ['Subsurface Weight', 'Subsurface'], kw['sss'])
    if 'sheen' in kw:
        pin(p, ['Sheen Weight', 'Sheen'], kw['sheen'])
    if 'emit' in kw:
        pin(p, ['Emission Color', 'Emission'], (*kw['emit'], 1))
        pin(p, 'Emission Strength', kw.get('emit_strength', 1.0))
    return mat


def node(nt, kind, **props):
    n = nt.nodes.new(kind)
    for k, v in props.items():
        setattr(n, k, v)
    return n


def link(nt, a, b):
    nt.links.new(a, b)


def assign(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def box(name, size, loc, mat=None, bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel:
        m = o.modifiers.new('bevel', 'BEVEL')
        m.width = bevel
        m.segments = 3
        m.limit_method = 'ANGLE'
    if mat:
        assign(o, mat)
    return o


def cylinder(name, r, depth, loc, mat=None, verts=48, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    bpy.ops.object.shade_smooth()
    if mat:
        assign(o, mat)
    return o


def sphere(name, r, loc, mat=None, seg=32):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=seg // 2, radius=r, location=loc)
    o = bpy.context.active_object
    o.name = name
    bpy.ops.object.shade_smooth()
    if mat:
        assign(o, mat)
    return o


def lathe(name, profile, loc, mat=None, steps=48):
    """Profil (r, z) çiftlerinden dönel cisim: piyon, hokka, lamba ayağı."""
    bm = bmesh.new()
    rings = []
    for (r, z) in profile:
        ring = []
        for s in range(steps):
            a = 2 * math.pi * s / steps
            ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), z)))
        rings.append(ring)
    for i in range(len(rings) - 1):
        for s in range(steps):
            a, b = rings[i][s], rings[i][(s + 1) % steps]
            c, d = rings[i + 1][(s + 1) % steps], rings[i + 1][s]
            bm.faces.new((a, b, c, d))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    o.location = loc
    for p in me.polygons:
        p.use_smooth = True
    if mat:
        assign(o, mat)
    return o


# ------------------------------------------------------------------- sahne ---


def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    # Zerrelerin süzülmesi düzgün hızda olsun (Blender 5'te eylem eğrileri katmanlı; ayar önceden).
    bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.render.resolution_x, sc.render.resolution_y = OPT['res']
    sc.render.resolution_percentage = 100
    sc.render.fps = FPS
    sc.cycles.samples = OPT['samples']
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.adaptive_threshold = 0.02
    sc.cycles.use_denoising = True
    # Kareler arasında sahne verisi korunur: yalnız kamera ve zerreler oynar.
    sc.render.use_persistent_data = True
    sc.cycles.max_bounces = 6
    sc.cycles.diffuse_bounces = 3
    sc.cycles.glossy_bounces = 3
    sc.cycles.transmission_bounces = 6
    sc.cycles.volume_bounces = 0
    sc.cycles.caustics_reflective = False
    sc.cycles.caustics_refractive = False
    sc.cycles.blur_glossy = 1.0
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        for kind in ('OPTIX', 'CUDA'):
            try:
                prefs.compute_device_type = kind
                prefs.get_devices()
                if any(d.type == kind for d in prefs.devices):
                    for d in prefs.devices:
                        d.use = d.type == kind
                    sc.cycles.device = 'GPU'
                    # OIDN (GPU) kareden kareye OptiX'ten daha kararlı: koyu odada titreme olmasın.
                    try:
                        sc.cycles.denoiser = 'OPENIMAGEDENOISE'
                        sc.cycles.denoising_use_gpu = True
                    except (TypeError, AttributeError):
                        pass
                    break
            except TypeError:
                continue
    except Exception as err:
        print('[menu-scene] GPU yok:', err)
    try:
        sc.view_settings.view_transform = 'AgX'
        for look in ('AgX - Medium High Contrast', 'Medium High Contrast', 'AgX - Base Contrast'):
            try:
                sc.view_settings.look = look
                break
            except TypeError:
                continue
    except TypeError:
        sc.view_settings.view_transform = 'Filmic'
    sc.view_settings.exposure = 0.0
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGB'
    sc.render.image_settings.color_depth = '8'

    # Dünya: neredeyse karanlık oda; yansımalar için soluk soğuk bir dolgu.
    world = bpy.data.worlds.new('oda')
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (0.012, 0.014, 0.018, 1)
    bg.inputs['Strength'].default_value = 1.0
    sc.world = world
    return sc


def wood_material(name, tint=(0.18, 0.08, 0.035), scale=6.0, rough=0.32, coat=0.45):
    """Ceviz: uzun damar (dalga dokusu, gürültüyle bükülmüş) + gözenek; cilalı."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    p = nt.nodes['Principled BSDF']
    tc = node(nt, 'ShaderNodeTexCoord')
    mp = node(nt, 'ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (scale * 0.18, scale * 2.2, scale * 0.18)
    link(nt, tc.outputs['Object'], mp.inputs['Vector'])
    noise = node(nt, 'ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 3.0
    noise.inputs['Detail'].default_value = 6.0
    link(nt, mp.outputs['Vector'], noise.inputs['Vector'])
    wave = node(nt, 'ShaderNodeTexWave')
    wave.wave_type = 'BANDS'
    wave.bands_direction = 'X'
    wave.inputs['Scale'].default_value = 2.0
    wave.inputs['Distortion'].default_value = 9.0
    wave.inputs['Detail'].default_value = 4.0
    link(nt, mp.outputs['Vector'], wave.inputs['Vector'])
    pore = node(nt, 'ShaderNodeTexNoise')
    pore.inputs['Scale'].default_value = 900.0
    pore.inputs['Detail'].default_value = 2.0
    link(nt, tc.outputs['Object'], pore.inputs['Vector'])
    ramp = node(nt, 'ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (tint[0] * 0.45, tint[1] * 0.45, tint[2] * 0.45, 1)
    ramp.color_ramp.elements[1].color = (*tint, 1)
    mix = node(nt, 'ShaderNodeMath', operation='MULTIPLY_ADD')
    link(nt, wave.outputs['Fac'], mix.inputs[0])
    mix.inputs[1].default_value = 0.75
    link(nt, noise.outputs['Fac'], mix.inputs[2])
    link(nt, mix.outputs[0], ramp.inputs['Fac'])
    link(nt, ramp.outputs['Color'], p.inputs['Base Color'])
    pin(p, 'Roughness', rough)
    pin(p, ['Coat Weight', 'Clearcoat'], coat)
    pin(p, ['Coat Roughness', 'Clearcoat Roughness'], 0.12)
    bump = node(nt, 'ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.08
    link(nt, pore.outputs['Fac'], bump.inputs['Height'])
    link(nt, bump.outputs['Normal'], p.inputs['Normal'])
    return mat


def brass(name='pirinç', dark=False):
    mat = material(name, base=(0.62, 0.43, 0.18) if not dark else (0.4, 0.27, 0.11), rough=0.28, metal=1.0)
    nt = mat.node_tree
    p = nt.nodes['Principled BSDF']
    # Eskime: yüzeyde düzensiz pürüz ve koyulaşma (girintilerde patina).
    n = node(nt, 'ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = 60.0
    n.inputs['Detail'].default_value = 8.0
    r = node(nt, 'ShaderNodeMapRange')
    r.inputs['To Min'].default_value = 0.2
    r.inputs['To Max'].default_value = 0.5
    link(nt, n.outputs['Fac'], r.inputs['Value'])
    link(nt, r.outputs['Result'], p.inputs['Roughness'])
    return mat


# ------------------------------------------------------------------- maket ---


def load_world():
    import json
    d = OPT['data']
    meta = json.load(open(os.path.join(d, 'meta.json')))
    W, H = meta['W'], meta['H']
    h = np.fromfile(os.path.join(d, 'height.f32'), dtype='<f4').reshape(H, W)
    land = np.fromfile(os.path.join(d, 'land.u8'), dtype=np.uint8).reshape(H, W)
    col = np.fromfile(os.path.join(d, 'color.u8'), dtype=np.uint8).reshape(H, W, 3)
    border = np.fromfile(os.path.join(d, 'border.u8'), dtype=np.uint8).reshape(H, W)
    return W, H, h, land, col, border


def image_from(name, rgba):
    """numpy (H, W, 4) 0..1 → Blender resmi (satırlar alttan üste)."""
    H, W = rgba.shape[:2]
    img = bpy.data.images.new(name, W, H, alpha=True, float_buffer=True)
    img.pixels.foreach_set(np.ascontiguousarray(rgba[::-1]).astype(np.float32).ravel())
    img.pack()
    img.colorspace_settings.name = 'Non-Color'
    return img


def relief(size_x=1.8, mesh_w=900, exaggerate=0.1):
    """Maket: yükseklik alanından ızgara. Deniz tabanı da oyulur; üstüne vernik camı biner."""
    W, H, h, land, col, border = load_world()
    size_y = size_x * H / W
    mw = mesh_w
    mh = int(round(mw * H / W))
    ys = np.linspace(0, H - 1, mh)
    xs = np.linspace(0, W - 1, mw)
    hs = h[np.round(ys).astype(int)][:, np.round(xs).astype(int)]
    z = (hs - 0.5) * exaggerate
    gx, gy = np.meshgrid(np.linspace(-size_x / 2, size_x / 2, mw), np.linspace(size_y / 2, -size_y / 2, mh))
    verts = np.stack([gx, gy, z], -1).reshape(-1, 3)
    idx = np.arange(mw * mh).reshape(mh, mw)
    quads = np.stack([idx[:-1, :-1], idx[:-1, 1:], idx[1:, 1:], idx[1:, :-1]], -1).reshape(-1, 4)
    me = bpy.data.meshes.new('maket')
    me.vertices.add(len(verts))
    me.vertices.foreach_set('co', verts.astype(np.float32).ravel())
    me.loops.add(quads.size)
    me.loops.foreach_set('vertex_index', quads.astype(np.int32).ravel())
    me.polygons.add(len(quads))
    me.polygons.foreach_set('loop_start', (np.arange(len(quads)) * 4).astype(np.int32))
    me.polygons.foreach_set('loop_total', np.full(len(quads), 4, dtype=np.int32))
    uv = me.uv_layers.new(name='UVMap')
    u = (np.repeat(np.linspace(0, 1, mw)[None, :], mh, 0)).ravel()
    v = (np.repeat(np.linspace(1, 0, mh)[:, None], mw, 1)).ravel()
    luv = np.stack([u[quads.ravel()], v[quads.ravel()]], -1)
    uv.data.foreach_set('uv', luv.astype(np.float32).ravel())
    me.update()
    me.validate()
    me.polygons.foreach_set('use_smooth', np.ones(len(quads), dtype=bool))
    obj = bpy.data.objects.new('maket', me)
    bpy.context.collection.objects.link(obj)

    # Boya dokusu: ülke rengi soluk alçı boyası (doygunluk kısık), sınır koyu mürekkep,
    # deniz koyu lacivert. Yükseklik dokusu ince sırt ayrıntısının maskesi için.
    c = col.astype(np.float32) / 255.0
    gray = c.mean(-1, keepdims=True)
    paint = gray + (c - gray) * 0.85
    plaster = np.array([0.72, 0.66, 0.55], np.float32)
    paint = (paint * 0.78 + plaster * 0.22) * 0.82
    b = (border.astype(np.float32) / 255.0)[..., None]
    # Sınırı bir piksel yaymak: maket boyası fırçayla çekilmiş, keskin değil.
    bb = b.copy()
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        bb = np.maximum(bb, np.roll(np.roll(b, dx, 1), dy, 0) * 0.55)
    paint = paint * (1 - bb * 0.72) + np.array([0.12, 0.09, 0.07], np.float32) * bb * 0.72
    sea = np.array([0.03, 0.06, 0.085], np.float32)
    depth = np.clip((0.5 - h) * 2.0, 0, 1)[..., None]
    sea_col = sea * (1.0 - 0.5 * depth) + np.array([0.06, 0.11, 0.12], np.float32) * (1 - depth) * 0.6
    L = (land[..., None] > 0)
    rgb = np.where(L, paint, sea_col)
    mount = np.clip((h - 0.62) / 0.3, 0, 1)
    rgba = np.concatenate([rgb, np.where(L[..., 0], mount, 0)[..., None]], -1)
    img = image_from('maket-boya', rgba)

    mat = bpy.data.materials.new('maket')
    mat.use_nodes = True
    nt = mat.node_tree
    p = nt.nodes['Principled BSDF']
    tex = node(nt, 'ShaderNodeTexImage')
    tex.image = img
    tex.interpolation = 'Cubic'
    link(nt, tex.outputs['Color'], p.inputs['Base Color'])
    pin(p, 'Roughness', 0.78)
    pin(p, ['Subsurface Weight', 'Subsurface'], 0.05)
    # Dağlarda ince sırt ve erozyon izi (bump; geometriyi şişirmeden).
    tc = node(nt, 'ShaderNodeTexCoord')
    ridge = node(nt, 'ShaderNodeTexNoise')
    try:
        ridge.noise_type = 'RIDGED_MULTIFRACTAL'
    except (AttributeError, TypeError):
        pass
    ridge.inputs['Scale'].default_value = 38.0
    ridge.inputs['Detail'].default_value = 9.0
    link(nt, tc.outputs['Object'], ridge.inputs['Vector'])
    grain = node(nt, 'ShaderNodeTexNoise')
    grain.inputs['Scale'].default_value = 420.0
    grain.inputs['Detail'].default_value = 3.0
    link(nt, tc.outputs['Object'], grain.inputs['Vector'])
    mul = node(nt, 'ShaderNodeMath', operation='MULTIPLY')
    link(nt, ridge.outputs['Fac'], mul.inputs[0])
    link(nt, tex.outputs['Alpha'], mul.inputs[1])
    add = node(nt, 'ShaderNodeMath', operation='MULTIPLY_ADD')
    link(nt, grain.outputs['Fac'], add.inputs[0])
    add.inputs[1].default_value = 0.08
    link(nt, mul.outputs[0], add.inputs[2])
    bump = node(nt, 'ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.55
    bump.inputs['Distance'].default_value = 0.004
    link(nt, add.outputs[0], bump.inputs['Height'])
    link(nt, bump.outputs['Normal'], p.inputs['Normal'])
    assign(obj, mat)

    # Deniz vernik camı: deniz seviyesinde ince reçine levha; derin yerler koyu görünür.
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, -0.0005))
    glass = bpy.context.active_object
    glass.name = 'vernik'
    glass.scale = (size_x, size_y, 1)
    resin = material('reçine', base=(0.02, 0.05, 0.06), rough=0.1, transmission=0.55, ior=1.5, coat=1.0, coat_rough=0.09)
    assign(glass, resin)
    # Kara camın üstünde kalsın: cam yalnız deniz seviyesinde, karayı örtmez (kara z > 0).

    # Maketin ahşap çerçevesi.
    frame = wood_material('çerçeve', tint=(0.12, 0.055, 0.025), scale=10)
    t = 0.05
    for (sx, sy, x, y) in ((size_x + 2 * t, t, 0, size_y / 2 + t / 2), (size_x + 2 * t, t, 0, -size_y / 2 - t / 2),
                           (t, size_y, size_x / 2 + t / 2, 0), (t, size_y, -size_x / 2 - t / 2, 0)):
        box('çerçeve', (sx, sy, 0.05), (x, y, 0.0), frame, bevel=0.006)
    return obj, size_x, size_y, (W, H, h, land)


# ----------------------------------------------------------------- dekor ---


def room(table_z):
    # Masa: maketin altında ve çevresinde geniş ceviz tabla.
    walnut = wood_material('ceviz')
    box('masa', (3.0, 2.0, 0.07), (0.15, 0, -0.06), walnut, bevel=0.012)
    box('masa-kenar', (3.06, 2.06, 0.03), (0.15, 0, -0.11), walnut, bevel=0.01)
    # Zemin ve duvar: loş, koyu.
    floor = wood_material('zemin', tint=(0.07, 0.04, 0.025), scale=3, rough=0.55, coat=0.1)
    box('zemin', (14, 14, 0.1), (0, 0, -0.95), floor)
    plaster = material('sıva', base=(0.16, 0.15, 0.13), rough=0.9)
    box('duvar-arka', (14, 0.2, 6), (0, 3.4, 2.0), plaster)
    box('duvar-sol', (0.2, 14, 6), (-4.2, 0, 2.0), plaster)
    # Sağ arka pencere: duvarda boşluk + pencere çerçevesi; ışık dışarıdan.
    win = bpy.data.objects['duvar-arka']
    hole = box('pencere-boşluk', (1.5, 0.6, 2.2), (2.0, 3.4, 1.6))
    mod = win.modifiers.new('pencere', 'BOOLEAN')
    mod.object = hole
    mod.operation = 'DIFFERENCE'
    hole.hide_render = True
    hole.display_type = 'WIRE'
    sash = material('pencere', base=(0.05, 0.045, 0.04), rough=0.6)
    for x in (1.25, 2.0, 2.75):
        box('kayıt', (0.05, 0.08, 2.2), (x, 3.32, 1.6), sash)
    for z in (0.5, 1.2, 1.9, 2.7):
        box('kayıt', (1.5, 0.08, 0.05), (2.0, 3.32, z), sash)
    pane = material('cam', base=(0.9, 0.95, 1.0), rough=0.05, transmission=1.0, ior=1.5)
    bpy.ops.mesh.primitive_plane_add(size=1, location=(2.0, 3.35, 1.6), rotation=(math.radians(90), 0, 0))
    g = bpy.context.active_object
    g.scale = (1.5, 2.2, 1)
    assign(g, pane)
    # Kırıcı cam Cycles'ta doğrudan güneşi keser (kostik kapalı): cam gölge düşürmez.
    g.visible_shadow = False
    # Dışarısı: soğuk sabah gökyüzü (pencereden görünen parlak alan).
    sky = material('dış', base=(0, 0, 0), emit=(0.62, 0.72, 0.86), emit_strength=1.2)
    out = box('dışarı', (6, 0.1, 6), (2.0, 5.5, 1.6), sky)
    out.visible_shadow = False


def props(size_x, size_y, world):
    W, H, h, land = world
    brass_m = brass()
    dark_brass = brass('pirinç-koyu', dark=True)

    def land_point(u0, u1, v0, v1):
        for _ in range(400):
            u, v = rng.uniform(u0, u1), rng.uniform(v0, v1)
            px, py = int(u * (W - 1)), int(v * (H - 1))
            if land[py, px] and h[py, px] < 0.85:
                x = (u - 0.5) * size_x
                y = (0.5 - v) * size_y
                z = (h[py, px] - 0.5) * 0.1
                return x, y, z
        return (u0 - 0.5) * size_x, (0.5 - v0) * size_y, 0.0

    # Piyonlar: iki ordu, pirinç gövde, emaye başlık (kırmızı ve mavi), maketin sağ yarısında.
    red = material('emaye-kırmızı', base=(0.42, 0.04, 0.03), rough=0.22, coat=0.8)
    blue = material('emaye-mavi', base=(0.04, 0.08, 0.26), rough=0.22, coat=0.8)
    pawn_profile = [(0.0, 0), (0.024, 0), (0.025, 0.006), (0.016, 0.012), (0.0095, 0.03), (0.008, 0.048),
                    (0.0125, 0.054), (0.0125, 0.058), (0.0, 0.06)]
    for i in range(9):
        side = i % 2
        x, y, z = land_point(0.48 + 0.04 * side, 0.82, 0.25, 0.75)
        lathe('piyon', pawn_profile, (x, y, z), brass_m)
        sphere('piyon-baş', 0.0125, (x, y, z + 0.068), red if side else blue)
    # Bayrakçıklar: iğne + bez üçgen, maketin üstünde.
    cloth_r = material('bez-kırmızı', base=(0.5, 0.05, 0.04), rough=0.85, sheen=0.6)
    cloth_w = material('bez-beyaz', base=(0.75, 0.72, 0.64), rough=0.85, sheen=0.6)
    for i in range(7):
        x, y, z = land_point(0.35, 0.9, 0.2, 0.8)
        cylinder('iğne', 0.0016, 0.13, (x, y, z + 0.065), dark_brass, verts=12)
        bm = bmesh.new()
        a = bm.verts.new((0, 0, 0.125)); b = bm.verts.new((0.07, 0.006, 0.106)); c = bm.verts.new((0, 0, 0.087))
        bm.faces.new((a, b, c))
        me = bpy.data.meshes.new('bayrakçık'); bm.to_mesh(me); bm.free()
        f = bpy.data.objects.new('bayrakçık', me)
        bpy.context.collection.objects.link(f)
        f.location = (x, y, z)
        f.rotation_euler = (0, 0, rng.uniform(-0.6, 0.6))
        sol = f.modifiers.new('kalınlık', 'SOLIDIFY'); sol.thickness = 0.0006
        assign(f, cloth_r if i % 3 else cloth_w)

    # Pergel: iki ince bacak (sivri) + menteşe, maketin sağ ön köşesinde yatık.
    steel = material('çelik', base=(0.55, 0.56, 0.58), rough=0.2, metal=1.0)
    px0, py0 = size_x * 0.36, -size_y * 0.5 - 0.1
    for s in (-1, 1):
        leg = cylinder('pergel', 0.0025, 0.2, (px0 + s * 0.03, py0, 0.012), steel, verts=16,
                       rot=(math.radians(90), 0, math.radians(90) + s * 0.16))
        tip = leg.modifiers.new('sivri', 'SIMPLE_DEFORM')
        tip.deform_method = 'TAPER'
        tip.factor = -0.9
        tip.deform_axis = 'Z'
    cylinder('pergel-mil', 0.007, 0.012, (px0 - 0.1, py0, 0.012), brass_m, verts=24)

    # Cetvel: uzun ince ahşap, pirinç uçlu; ön kenar boyunca.
    ruler_wood = wood_material('cetvel', tint=(0.55, 0.38, 0.18), scale=30, rough=0.4, coat=0.3)
    r = box('cetvel', (0.6, 0.035, 0.006), (size_x * 0.1, -size_y * 0.5 - 0.12, -0.022), ruler_wood, bevel=0.0015)
    r.rotation_euler = (0, 0, math.radians(8))

    # Kâğıtlar: sağ önde üst üste üç yaprak, hafif kıvrık, kenarları kararmış.
    paper = material('kâğıt', base=(0.78, 0.72, 0.58), rough=0.85, sss=0.08)
    pt = paper.node_tree
    pp = pt.nodes['Principled BSDF']
    fib = node(pt, 'ShaderNodeTexNoise'); fib.inputs['Scale'].default_value = 140.0; fib.inputs['Detail'].default_value = 8.0
    bmp = node(pt, 'ShaderNodeBump'); bmp.inputs['Strength'].default_value = 0.05
    link(pt, fib.outputs['Fac'], bmp.inputs['Height'])
    link(pt, bmp.outputs['Normal'], pp.inputs['Normal'])
    for i, (x, y, rot) in enumerate(((1.12, -0.7, 12), (1.24, -0.58, -7), (1.0, -0.82, 25))):
        bpy.ops.mesh.primitive_grid_add(x_subdivisions=24, y_subdivisions=32, size=1, location=(x, y, -0.0235 + i * 0.0008))
        sh = bpy.context.active_object
        sh.name = 'kâğıt'
        sh.scale = (0.21, 0.297, 1)
        sh.rotation_euler = (0, 0, math.radians(rot))
        bend = sh.modifiers.new('kıvrım', 'SIMPLE_DEFORM')
        bend.deform_method = 'BEND'
        bend.angle = math.radians(rng.uniform(4, 10))
        bend.deform_axis = 'X'
        assign(sh, paper)

    # Mürekkep hokkası: cam gövde + koyu mürekkep + pirinç kapak.
    glass = material('hokka-cam', base=(0.85, 0.9, 0.88), rough=0.03, transmission=1.0, ior=1.5)
    ink = material('mürekkep', base=(0.005, 0.006, 0.012), rough=0.05, coat=1.0)
    ix, iy = 1.3, -0.22
    lathe('hokka', [(0, 0), (0.045, 0), (0.048, 0.006), (0.048, 0.05), (0.03, 0.062), (0.018, 0.068), (0.018, 0.078), (0, 0.078)],
          (ix, iy, -0.025), glass)
    cylinder('mürekkep', 0.04, 0.03, (ix, iy, -0.008), ink)
    cylinder('kapak', 0.021, 0.014, (ix, iy, 0.06), brass_m)

    # Banker lambası: pirinç ayak + gövde + kol, yatay yeşil cam abajur (altı açık yarım
    # silindir), içinde ampul. Masanın sağ arkasında, maketin köşesine ışık düşürür.
    lx, ly, lz = 1.08, 0.42, -0.025
    lathe('lamba-ayak', [(0, 0), (0.1, 0), (0.1, 0.012), (0.075, 0.02), (0.02, 0.03), (0.013, 0.05), (0.013, 0.24), (0, 0.24)],
          (lx, ly, lz), brass_m)
    cylinder('lamba-kol', 0.008, 0.12, (lx - 0.05, ly, lz + 0.24), brass_m, verts=16, rot=(0, math.radians(90), 0))
    shade = material('abajur', base=(0.02, 0.2, 0.08), rough=0.06, transmission=0.4, ior=1.5, coat=1.0)
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.075, depth=0.3, location=(0, 0, 0),
                                        rotation=(0, math.radians(90), 0))
    sh = bpy.context.active_object
    sh.name = 'abajur'
    bpy.ops.object.transform_apply(rotation=True)
    bm = bmesh.new()
    bm.from_mesh(sh.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -0.02], context='VERTS')
    bm.to_mesh(sh.data)
    bm.free()
    sol = sh.modifiers.new('kalınlık', 'SOLIDIFY')
    sol.thickness = 0.003
    bpy.ops.object.shade_smooth()
    assign(sh, shade)
    sh.location = (lx - 0.1, ly, lz + 0.24)
    sh.rotation_euler = (0, 0, math.radians(-25))
    bulb = material('ampul', base=(1, 0.8, 0.5), emit=(1.0, 0.62, 0.3), emit_strength=25.0)
    cylinder('ampul', 0.012, 0.2, (lx - 0.1, ly, lz + 0.23), bulb, verts=16, rot=(0, math.radians(90), math.radians(-25)))
    lamp = bpy.data.lights.new('lamba', 'AREA')
    lamp.shape = 'RECTANGLE'
    lamp.size, lamp.size_y = 0.22, 0.06
    lamp.energy = 34.0
    lamp.color = (1.0, 0.68, 0.4)
    lo = bpy.data.objects.new('lamba', lamp)
    bpy.context.collection.objects.link(lo)
    lo.location = (lx - 0.1, ly, lz + 0.215)
    lo.rotation_euler = (0, 0, math.radians(-25))
    # Lambanın ışığı havadaki tozda sütun çizmesin (huzme yalnız pencerenin işi).
    lo.visible_volume_scatter = False
    try:
        skip = bpy.data.collections.new('lamba-hariç')
        bpy.context.scene.collection.children.link(skip)
        for name in ('lamba-ayak', 'lamba-kol'):
            ob = bpy.data.objects.get(name)
            if ob:
                skip.objects.link(ob)
        lo.light_linking.receiver_collection = skip
        for item in skip.collection_objects:
            item.light_linking.link_state = 'EXCLUDE'
    except Exception as err:
        print('[menu-scene] ışık bağlantısı yok:', err)


def lights_and_air(volume):
    # Pencereden düşen sabah ışığı: alçak, soğuk, keskin.
    sun = bpy.data.lights.new('güneş', 'SUN')
    sun.energy = 3.4
    sun.angle = math.radians(1.2)
    sun.color = (0.78, 0.86, 1.0)
    so = bpy.data.objects.new('güneş', sun)
    bpy.context.collection.objects.link(so)
    # Işık sağ arkadan, aşağı ve sola doğru: masa üstünde pencere izi.
    d = (Vector((0.45, 0.1, 0.0)) - Vector((2.0, 3.4, 1.9))).normalized()
    so.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    # Odanın sol yarısı için çok zayıf dolgu (yazının altı karanlık ama ölü değil).
    fill = bpy.data.lights.new('dolgu', 'AREA')
    fill.size = 3.0
    fill.energy = 18.0
    fill.color = (0.55, 0.62, 0.8)
    fo = bpy.data.objects.new('dolgu', fill)
    bpy.context.collection.objects.link(fo)
    fo.location = (-1.5, -3.0, 2.6)
    fo.rotation_euler = (math.radians(50), 0, math.radians(-25))
    if volume:
        # Toz huzmesi: yalnız pencere ile masa arasındaki kutuda hacim (bütün oda değil: hız).
        vol = bpy.data.materials.new('toz')
        vol.use_nodes = True
        nt = vol.node_tree
        nt.nodes.remove(nt.nodes['Principled BSDF'])
        pv = node(nt, 'ShaderNodeVolumePrincipled')
        pv.inputs['Density'].default_value = 0.045
        pv.inputs['Anisotropy'].default_value = 0.55
        pv.inputs['Color'].default_value = (0.85, 0.88, 0.95, 1)
        link(nt, pv.outputs['Volume'], nt.nodes['Material Output'].inputs['Volume'])
        b = box('hava', (2.6, 3.2, 2.2), (1.0, 1.6, 1.0))
        assign(b, vol)
    # Toz zerreleri: ışık huzmesinde asılı küçük parçacıklar, yavaşça süzülür.
    mote = material('zerre', base=(0.95, 0.93, 0.9), rough=0.5, sss=0.3)
    d = (Vector((0.45, 0.1, 0.0)) - Vector((2.0, 3.4, 1.9)))
    for i in range(220):
        # Yalnız huzmenin içinde: pencereden masaya giden doğru üzerinde, küçük bir sapmayla.
        t = rng.uniform(0.25, 0.95)
        c = Vector((2.0, 3.4, 1.9)) + d * t
        x, y, z = c.x + rng.uniform(-0.35, 0.35), c.y + rng.uniform(-0.2, 0.2), c.z + rng.uniform(-0.25, 0.25)
        s = sphere('zerre', rng.uniform(0.0006, 0.0014), (x, y, z), mote, seg=8)
        s.keyframe_insert('location', frame=0)
        s.location = (x + rng.uniform(-0.03, 0.03), y + rng.uniform(-0.02, 0.02), z - rng.uniform(0.005, 0.03))
        s.keyframe_insert('location', frame=HALF)


def camera():
    cam = bpy.data.cameras.new('kamera')
    cam.lens = 50
    cam.sensor_width = 36
    cam.dof.use_dof = True
    cam.dof.aperture_fstop = 2.8
    co = bpy.data.objects.new('kamera', cam)
    bpy.context.collection.objects.link(co)
    bpy.context.scene.camera = co
    focus = bpy.data.objects.new('odak', None)
    bpy.context.collection.objects.link(focus)
    focus.location = (0.25, 0.05, 0.03)
    cam.dof.focus_object = focus
    # Masanın sol önünden, alçak; sağdaki lambaya ve pencereye doğru bakar.
    a = Vector((-1.3, -1.38, 0.52))
    b = Vector((-1.1, -1.3, 0.48))
    target_a = Vector((0.55, 0.3, -0.03))
    target_b = Vector((0.66, 0.34, -0.03))
    for f in range(0, HALF):
        t = (1 - math.cos(math.pi * f / max(1, HALF - 1))) / 2  # iki uçta hız sıfır: ping-pong dikişsiz
        p = a.lerp(b, t)
        tgt = target_a.lerp(target_b, t)
        co.location = p
        d = tgt - p
        co.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        co.keyframe_insert('location', frame=f)
        co.keyframe_insert('rotation_euler', frame=f)
    return co


def main():
    sc = setup()
    obj, sx, sy, world = relief()
    room(0)
    props(sx, sy, world)
    lights_and_air(OPT['volume'])
    camera()
    os.makedirs(OPT['out'], exist_ok=True)
    if OPT['still'] is not None:
        sc.frame_set(OPT['still'])
        sc.render.filepath = os.path.join(OPT['out'], f'still_{OPT["still"]:03d}.png')
        bpy.ops.render.render(write_still=True)
        return
    sc.frame_start, sc.frame_end = OPT['frames']
    sc.render.filepath = os.path.join(OPT['out'], 'f_')
    bpy.ops.render.render(animation=True)


main()
