"""İdeoloji sahnelerinin ortak takımı (Blender 5.3, Cycles).

Ana menünün dört ideoloji sahnesi (scripts/art/ideology/<sahne>.py) bu dosyayı paylaşır:
ayar, malzeme, geometri, bez simülasyonu, dönen kamera ve kaldığı yerden süren kare döngüsü.

Döngü kuralı: video GERÇEK döngüdür (ileri-geri değil). Kameranın yolu ve bezlerin hareketi
N karelik periyotla döner; duman, kıvılcım, alev gibi tekrar etmeyen şeyler için N + F kare
render edilir ve encode.py son F kareyi baştaki F kareye görüntü düzeyinde eritir. Sabit sahne
ve kamera iki uçta aynı olduğu için erime yalnız dumanda görünür, o da duman gibi akar.

Kare döngüsü bpy.ops.render.render'ı kare kare çağırır: kalıcı veriyle BVH karelerin arasında
korunur, yarıda kalan render yeniden başlatılınca yazılmış kareleri atlar.
"""
import hashlib
import math
import os
import random
import sys
import time

import bpy
import bmesh
import numpy as np
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
FPS = 24


def log(*parts):
    print('[ideoloji]', *parts, flush=True)


# ---------------------------------------------------------------- argümanlar ---


def args(defaults):
    """`-- --res 1920 1080 --samples 128 --frames 0 263 --still 0 --out .shots/x --pct 50`"""
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    opt = {'res': (1920, 1080), 'samples': 128, 'frames': None, 'still': None, 'out': None,
           'pct': 100, 'force': False, 'every': 1, 'novol': False, 'noise': 0.015}
    opt.update(defaults)
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == '--res': opt['res'] = (int(argv[i + 1]), int(argv[i + 2])); i += 3
        elif a == '--samples': opt['samples'] = int(argv[i + 1]); i += 2
        elif a == '--frames': opt['frames'] = (int(argv[i + 1]), int(argv[i + 2])); i += 3
        elif a == '--still': opt['still'] = [int(x) for x in argv[i + 1].split(',')]; i += 2
        elif a == '--out': opt['out'] = argv[i + 1]; i += 2
        elif a == '--pct': opt['pct'] = int(argv[i + 1]); i += 2
        elif a == '--every': opt['every'] = int(argv[i + 1]); i += 2
        elif a == '--noise': opt['noise'] = float(argv[i + 1]); i += 2
        elif a == '--force': opt['force'] = True; i += 1
        elif a == '--novol': opt['novol'] = True; i += 1
        else: i += 1
    if opt['out'] and not os.path.isabs(opt['out']):
        opt['out'] = os.path.join(ROOT, opt['out'])
    return opt


# --------------------------------------------------------------------- ayar ---


def setup(opt, exposure=0.0, look='AgX - Medium High Contrast', bounces=(8, 4, 4, 8, 2)):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.render.resolution_x, sc.render.resolution_y = opt['res']
    sc.render.resolution_percentage = opt['pct']
    sc.render.fps = FPS
    sc.cycles.samples = opt['samples']
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.adaptive_threshold = opt.get('noise', 0.015)
    sc.cycles.use_denoising = True
    sc.render.use_persistent_data = True
    total, diffuse, glossy, transmission, volume = bounces
    sc.cycles.max_bounces = total
    sc.cycles.diffuse_bounces = diffuse
    sc.cycles.glossy_bounces = glossy
    sc.cycles.transmission_bounces = transmission
    sc.cycles.volume_bounces = volume
    sc.cycles.transparent_max_bounces = 16
    sc.cycles.caustics_reflective = False
    sc.cycles.caustics_refractive = False
    sc.cycles.blur_glossy = 1.0
    # Işık ağacı ve çok sayıda ışık (mum, lamba) için gerekli; kıvılcım gibi küçük ışıyanlar
    # da örneklenir.
    try:
        sc.cycles.use_light_tree = True
    except AttributeError:
        pass
    gpu(sc)
    try:
        sc.view_settings.view_transform = 'AgX'
        for name in (look, 'AgX - Medium High Contrast', 'Medium High Contrast', 'AgX - Base Contrast', 'None'):
            try:
                sc.view_settings.look = name
                break
            except TypeError:
                continue
    except TypeError:
        sc.view_settings.view_transform = 'Filmic'
    sc.view_settings.exposure = exposure
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGB'
    # 16 bit: koyu duman ve sis geçişleri 8 bitte basamaklanıyor; encode greni sonra dağıtır.
    sc.render.image_settings.color_depth = '16'
    sc.render.image_settings.compression = 15
    world = bpy.data.worlds.new('dunya')
    world.use_nodes = True
    sc.world = world
    return sc


def gpu(sc):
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
                    # OIDN (GPU) kareden kareye OptiX'ten kararlı: koyu sahnede kaynama olmasın.
                    try:
                        sc.cycles.denoiser = 'OPENIMAGEDENOISE'
                        sc.cycles.denoising_use_gpu = True
                    except (TypeError, AttributeError):
                        pass
                    log('aygıt', kind)
                    return
            except TypeError:
                continue
    except Exception as err:
        log('GPU yok:', err)


# ------------------------------------------------------------------ düğüm ---


def pin(node, names, value):
    """Principled girişleri sürümden sürüme ad değiştirdi: ilk bulunanı yaz."""
    for n in names if isinstance(names, (list, tuple)) else [names]:
        if n in node.inputs:
            node.inputs[n].default_value = value
            return node.inputs[n]
    return None


def node(nt, kind, **props):
    n = nt.nodes.new(kind)
    for k, v in props.items():
        setattr(n, k, v)
    return n


def link(nt, a, b):
    nt.links.new(a, b)


def principled(mat):
    return mat.node_tree.nodes['Principled BSDF']


def material(name, base=(0.5, 0.5, 0.5), rough=0.5, metal=0.0, **kw):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    p = principled(mat)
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
        pin(p, 'Sheen Roughness', kw.get('sheen_rough', 0.5))
    if 'spec' in kw:
        pin(p, ['Specular IOR Level', 'Specular'], kw['spec'])
    if 'emit' in kw:
        pin(p, ['Emission Color', 'Emission'], (*kw['emit'], 1))
        pin(p, 'Emission Strength', kw.get('emit_strength', 1.0))
    return mat


def noise_tex(nt, scale, detail=4.0, rough=0.55, coord='Object', kind=None, dim='3D'):
    tc = node(nt, 'ShaderNodeTexCoord')
    n = node(nt, 'ShaderNodeTexNoise')
    if kind:
        try:
            n.noise_type = kind
        except (AttributeError, TypeError):
            pass
    try:
        n.noise_dimensions = dim
    except (AttributeError, TypeError):
        pass
    n.inputs['Scale'].default_value = scale
    n.inputs['Detail'].default_value = detail
    n.inputs['Roughness'].default_value = rough
    link(nt, tc.outputs[coord], n.inputs['Vector'])
    return n


def map_range(nt, src, a, b, lo, hi):
    r = node(nt, 'ShaderNodeMapRange')
    r.inputs['From Min'].default_value = a
    r.inputs['From Max'].default_value = b
    r.inputs['To Min'].default_value = lo
    r.inputs['To Max'].default_value = hi
    link(nt, src, r.inputs['Value'])
    return r.outputs['Result']


def rough_variation(mat, lo, hi, scale=18.0, detail=6.0):
    """Pürüzlülük yüzey boyunca dalgalanır: tek değerli pürüz CG gibi okunur."""
    nt = mat.node_tree
    n = noise_tex(nt, scale, detail)
    link(nt, map_range(nt, n.outputs['Fac'], 0.3, 0.7, lo, hi), principled(mat).inputs['Roughness'])
    return mat


def bump(mat, scale=120.0, strength=0.08, distance=0.002, detail=4.0, coord='Object'):
    nt = mat.node_tree
    n = noise_tex(nt, scale, detail, coord=coord)
    b = node(nt, 'ShaderNodeBump')
    b.inputs['Strength'].default_value = strength
    b.inputs['Distance'].default_value = distance
    link(nt, n.outputs['Fac'], b.inputs['Height'])
    link(nt, b.outputs['Normal'], principled(mat).inputs['Normal'])
    return mat


def color_variation(mat, base, spread=0.25, scale=3.0, detail=5.0):
    """Taban rengi düşük frekansta koyulaşıp açılır (leke, eskime)."""
    nt = mat.node_tree
    n = noise_tex(nt, scale, detail)
    ramp = node(nt, 'ShaderNodeValToRGB')
    lo = tuple(c * (1 - spread) for c in base)
    hi = tuple(min(1.0, c * (1 + spread * 0.6)) for c in base)
    ramp.color_ramp.elements[0].position = 0.3
    ramp.color_ramp.elements[0].color = (*lo, 1)
    ramp.color_ramp.elements[1].position = 0.7
    ramp.color_ramp.elements[1].color = (*hi, 1)
    link(nt, n.outputs['Fac'], ramp.inputs['Fac'])
    link(nt, ramp.outputs['Color'], principled(mat).inputs['Base Color'])
    return mat


def gold(name='altın', base=(0.83, 0.6, 0.27), rough=(0.18, 0.34)):
    mat = material(name, base=base, rough=rough[0], metal=1.0)
    rough_variation(mat, *rough, scale=40.0)
    return mat


def brass(name='pirinç', dark=False):
    mat = material(name, base=(0.62, 0.43, 0.18) if not dark else (0.4, 0.27, 0.11), rough=0.28, metal=1.0)
    rough_variation(mat, 0.2, 0.5, scale=60.0, detail=8.0)
    return mat


def iron(name='demir', base=(0.07, 0.07, 0.075), rough=(0.45, 0.75), rust=0.0):
    mat = material(name, base=base, rough=0.6, metal=0.85)
    rough_variation(mat, *rough, scale=25.0)
    bump(mat, scale=300.0, strength=0.05)
    return mat


def stone(name, base, rough=(0.55, 0.9), scale=2.5, spread=0.3, bump_strength=0.12):
    mat = material(name, base=base, rough=0.8)
    color_variation(mat, base, spread=spread, scale=scale)
    rough_variation(mat, *rough, scale=12.0)
    bump(mat, scale=90.0, strength=bump_strength, distance=0.004)
    return mat


def marble(name, base=(0.06, 0.06, 0.07), vein=(0.42, 0.42, 0.44), rough=0.12, scale=1.4, coat=0.0):
    """Cilalı mermer: damar (gürültüyle bükülmüş dalga) + parlak yüzey."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    p = principled(mat)
    tc = node(nt, 'ShaderNodeTexCoord')
    n = node(nt, 'ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = scale * 1.5
    n.inputs['Detail'].default_value = 12.0
    n.inputs['Roughness'].default_value = 0.6
    link(nt, tc.outputs['Object'], n.inputs['Vector'])
    wave = node(nt, 'ShaderNodeTexWave')
    wave.inputs['Scale'].default_value = scale
    wave.inputs['Distortion'].default_value = 14.0
    wave.inputs['Detail'].default_value = 8.0
    wave.inputs['Detail Scale'].default_value = 2.0
    link(nt, tc.outputs['Object'], wave.inputs['Vector'])
    mixf = node(nt, 'ShaderNodeMath', operation='MULTIPLY')
    link(nt, wave.outputs['Fac'], mixf.inputs[0])
    link(nt, n.outputs['Fac'], mixf.inputs[1])
    ramp = node(nt, 'ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (*base, 1)
    e = ramp.color_ramp.elements.new(0.5)
    e.color = (*[c * 1.3 for c in base], 1)
    ramp.color_ramp.elements[-1].position = 0.62
    ramp.color_ramp.elements[-1].color = (*vein, 1)
    link(nt, mixf.outputs[0], ramp.inputs['Fac'])
    link(nt, ramp.outputs['Color'], p.inputs['Base Color'])
    pin(p, 'Roughness', rough)
    if coat:
        pin(p, ['Coat Weight', 'Clearcoat'], coat)
        pin(p, ['Coat Roughness', 'Clearcoat Roughness'], 0.03)
    rough_variation(mat, rough * 0.6, rough * 2.2, scale=6.0)
    return mat


def wood(name, tint=(0.18, 0.08, 0.035), scale=6.0, rough=0.32, coat=0.45):
    """Ceviz: uzun damar (dalga dokusu, gürültüyle bükülmüş) + gözenek; cilalı."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    p = principled(mat)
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
    b = node(nt, 'ShaderNodeBump')
    b.inputs['Strength'].default_value = 0.08
    link(nt, pore.outputs['Fac'], b.inputs['Height'])
    link(nt, b.outputs['Normal'], p.inputs['Normal'])
    return mat


def emission(name, color, strength):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.remove(principled(mat))
    e = node(nt, 'ShaderNodeEmission')
    e.inputs['Color'].default_value = (*color, 1)
    e.inputs['Strength'].default_value = strength
    link(nt, e.outputs[0], nt.nodes['Material Output'].inputs['Surface'])
    return mat


def volume_material(name, density=0.02, color=(0.9, 0.92, 0.95), anisotropy=0.5, noise=None):
    """Hava: sabit yoğunluk ya da (noise=(ölçek, kontrast)) dalgalı sis."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.remove(principled(mat))
    pv = node(nt, 'ShaderNodeVolumePrincipled')
    pv.inputs['Color'].default_value = (*color, 1)
    pv.inputs['Anisotropy'].default_value = anisotropy
    if noise:
        sc, contrast = noise
        n = noise_tex(nt, sc, 3.0, 0.5)
        m = node(nt, 'ShaderNodeMath', operation='MULTIPLY')
        m.inputs[1].default_value = density
        link(nt, map_range(nt, n.outputs['Fac'], 0.5 - 0.5 / contrast, 0.5 + 0.5 / contrast, 0.15, 1.6), m.inputs[0])
        link(nt, m.outputs[0], pv.inputs['Density'])
    else:
        pv.inputs['Density'].default_value = density
    link(nt, pv.outputs['Volume'], nt.nodes['Material Output'].inputs['Volume'])
    return mat


def assign(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    return obj


# ---------------------------------------------------------------- geometri ---


def active():
    return bpy.context.active_object


def box(name, size, loc, mat=None, bevel=0.0, rot=(0, 0, 0), segments=3):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = active()
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel:
        m = o.modifiers.new('bevel', 'BEVEL')
        m.width = bevel
        m.segments = segments
        m.limit_method = 'ANGLE'
    if mat:
        assign(o, mat)
    return o


def cylinder(name, r, depth, loc, mat=None, verts=48, rot=(0, 0, 0), smooth=True, bevel=0.0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc, rotation=rot)
    o = active()
    o.name = name
    if smooth:
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(40)) if hasattr(bpy.ops.object, 'shade_smooth_by_angle') else bpy.ops.object.shade_smooth()
    if bevel:
        m = o.modifiers.new('bevel', 'BEVEL')
        m.width = bevel
        m.segments = 2
        m.limit_method = 'ANGLE'
    if mat:
        assign(o, mat)
    return o


def sphere(name, r, loc, mat=None, seg=32):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=seg // 2, radius=r, location=loc)
    o = active()
    o.name = name
    bpy.ops.object.shade_smooth()
    if mat:
        assign(o, mat)
    return o


def lathe(name, profile, loc, mat=None, steps=48, cap=True):
    """Profil (r, z) çiftlerinden dönel cisim: sütun, kaide, şamdan, kase."""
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
    if cap:
        if profile[0][0] > 1e-6:
            bm.faces.new(list(reversed(rings[0])))
        if profile[-1][0] > 1e-6:
            bm.faces.new(rings[-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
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


def bake_modifiers(obj):
    """Değiştiricileri ağa işler: kopyalar işlenmiş ağı paylaşır, her kopyada yeniden
    hesaplanmaz (ve dokulu yer değiştirme kopyada dokusuz kalıp şişmez)."""
    if not obj.modifiers:
        return obj
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(obj.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    obj.modifiers.clear()
    obj.data = me
    return obj


def instance(src, name, loc, rot=(0, 0, 0), scale=None):
    """Aynı ağı paylaşan kopya: bellek ve BVH için ucuz. Değiştiriciler önce işlenir."""
    bake_modifiers(src)
    o = bpy.data.objects.new(name, src.data)
    bpy.context.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = rot
    if scale:
        o.scale = scale
    return o


def mesh_object(name, verts, faces, mat=None, smooth=True, uvs=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    me.update()
    if uvs is not None:
        layer = me.uv_layers.new(name='UVMap')
        for poly in me.polygons:
            for li in poly.loop_indices:
                vi = me.loops[li].vertex_index
                layer.data[li].uv = uvs[vi]
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    if mat:
        assign(o, mat)
    return o


def light(name, kind, loc, energy, color=(1, 1, 1), rot=(0, 0, 0), size=0.1, size_y=None,
          spot=None, blend=0.3, shadow_soft=None, volume=True):
    data = bpy.data.lights.new(name, kind)
    data.energy = energy
    data.color = color
    if kind == 'AREA':
        data.shape = 'RECTANGLE' if size_y else 'SQUARE'
        data.size = size
        if size_y:
            data.size_y = size_y
    elif kind in ('POINT', 'SPOT'):
        data.shadow_soft_size = size
    elif kind == 'SUN':
        data.angle = size
    if kind == 'SPOT' and spot:
        data.spot_size = spot
        data.spot_blend = blend
    o = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = rot
    if not volume:
        o.visible_volume_scatter = False
    return o


def aim(obj, target):
    d = Vector(target) - obj.location
    obj.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


# ------------------------------------------------------------------- kamera ---


def camera(lens=35, fstop=2.8, sensor=36.0, focus=None, clip=(0.05, 400.0)):
    cam = bpy.data.cameras.new('kamera')
    cam.lens = lens
    cam.sensor_width = sensor
    cam.clip_start, cam.clip_end = clip
    co = bpy.data.objects.new('kamera', cam)
    bpy.context.collection.objects.link(co)
    bpy.context.scene.camera = co
    if focus is not None:
        cam.dof.use_dof = True
        cam.dof.aperture_fstop = fstop
        cam.dof.aperture_blades = 7
        if isinstance(focus, (int, float)):
            cam.dof.focus_distance = focus
        else:
            f = bpy.data.objects.new('odak', None)
            bpy.context.collection.objects.link(f)
            f.location = focus
            cam.dof.focus_object = f
    return co


def loop_phase(f, period):
    """0..1 periyodik ilerleme (kare f, periyot N)."""
    return (f % period) / period


def orbit_camera(cam, period, frames, pos, target):
    """Kamera konumu ve bakışı periyodik fonksiyondur: pos(u), target(u), u = 0..1.
    Anahtar kare her kareye yazılır; yol N karede kendine döner (gerçek döngü)."""
    for f in frames:
        u = loop_phase(f, period)
        p = Vector(pos(u))
        t = Vector(target(u))
        cam.location = p
        cam.rotation_euler = (t - p).to_track_quat('-Z', 'Y').to_euler()
        cam.keyframe_insert('location', frame=f)
        cam.keyframe_insert('rotation_euler', frame=f)


def drift(u, amp, phase=0.0):
    """Yumuşak gidiş-dönüş: u=0'da 0, u=0.5'te amp, u=1'de 0 (hız iki uçta da sürekli)."""
    return amp * (1 - math.cos(2 * math.pi * (u + phase))) / 2


# ------------------------------------------------------------------ bez sim ---

CACHE = os.path.join(ROOT, '.shots', 'ideology-cache')


def _cloth_key(spec):
    return hashlib.sha1(repr(sorted(spec.items())).encode()).hexdigest()[:12]


def simulate_cloth(spec):
    """Bez simülasyonu: spec ile tanımlanır, sonuç önbelleğe yazılır (N, V, 3).

    kind 'hang': üst kenar çubuğa iğneli (asılı sancak); 'fly': sol kenar gönderde (bayrak).
    Koordinatlar: bez x-z düzleminde, x = en, z = boy; 'hang' için üst kenar z=0, 'fly' için
    gönder kenarı x=0. Rüzgâr +x (fly) ya da +y (hang, bezin arkasına doğru) yönündedir.
    """
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, f'cloth-{_cloth_key(spec)}.npy')
    if os.path.exists(path):
        log('bez önbellekten', path)
        return np.load(path)
    t0 = time.time()
    cols, rows = spec['cols'], spec['rows']
    W, H = spec['w'], spec['h']
    total = spec['settle'] + spec['capture']
    # Simülasyon bağlam sahnesinde, kendi koleksiyonunda koşar (başsız Blender'da pencere yok:
    # ikinci bir sahnenin bağımlılık grafiği değerlendirilemiyor). Sahne kurulmadan ÖNCE
    # çağrılmalı: her karede bütün sahne değerlendirilir. Bitince nesneler silinir.
    sc = bpy.context.scene
    keep_range = (sc.frame_start, sc.frame_end, sc.frame_current)
    sc.frame_start, sc.frame_end = 1, total
    col = bpy.data.collections.new('bez-sim')
    sc.collection.children.link(col)
    us, vs = np.meshgrid(np.linspace(0, 1, cols + 1), np.linspace(0, 1, rows + 1))
    us, vs = us.ravel(), vs.ravel()
    faces = []
    for j in range(rows):
        for i in range(cols):
            a = j * (cols + 1) + i
            faces.append((a, a + cols + 1, a + cols + 2, a + 1))
    # Kusursuz düz levha rüzgârı simetrik yarar ve kıvrım geç doğar.
    jitter = 0.01 * np.sin(us * 9.0 + vs * 4.0) * W
    if spec['kind'] == 'hang':
        gather = spec.get('gather', 0.9)
        pleats = spec.get('pleats', 4)
        xs = ((1 - gather) / 2 + gather * us) * W
        ys = jitter + spec.get('pleat_depth', 0.02) * W * np.sin(us * math.pi * 2 * pleats) * (1 - 0.4 * vs)
        zs = -vs * H
        pinned = list(range(cols + 1))
    else:
        xs = us * W
        ys = jitter
        zs = (0.5 - vs) * H
        pinned = [j * (cols + 1) for j in range(rows + 1)]
    verts = np.column_stack((xs, ys, zs))
    me = bpy.data.meshes.new('bez')
    me.from_pydata(verts.tolist(), [], faces)
    me.update()
    ob = bpy.data.objects.new('bez', me)
    col.objects.link(ob)
    grp = ob.vertex_groups.new(name='igne')
    grp.add(pinned, 1.0, 'REPLACE')
    mod = ob.modifiers.new('bez', 'CLOTH')
    cs = mod.settings
    cs.vertex_group_mass = 'igne'
    cs.pin_stiffness = 1.0
    cs.quality = spec.get('quality', 10)
    cs.mass = spec.get('mass', 0.15)
    cs.tension_stiffness = spec.get('tension', 15.0)
    cs.compression_stiffness = spec.get('compression', 5.0)
    cs.shear_stiffness = spec.get('shear', 5.0)
    cs.bending_stiffness = spec.get('bending', 0.5)
    cs.air_damping = spec.get('air', 1.0)
    cs.effector_weights.gravity = spec.get('gravity', 1.0)
    mod.point_cache.frame_start = 1
    mod.point_cache.frame_end = total

    rng = np.random.default_rng(spec.get('seed', 1))
    bpy.ops.object.effector_add(type='WIND', location=(0, 0, 0))
    wind_data = bpy.context.object
    for c in list(wind_data.users_collection):
        c.objects.unlink(wind_data)
    col.objects.link(wind_data)
    wind_data.field.strength = spec['wind']
    wind_data.field.flow = spec.get('flow', 1.0)
    bpy.ops.object.effector_add(type='TURBULENCE', location=(0, 0, 0))
    turb = bpy.context.object
    for c in list(turb.users_collection):
        c.objects.unlink(turb)
    col.objects.link(turb)
    turb.field.strength = spec['turb']
    turb.field.size = spec.get('turb_size', 0.8)
    turb.field.flow = spec.get('turb_flow', 0.0)
    turb.field.seed = spec.get('seed', 1)
    base = (-math.pi / 2, 0.0, 0.0) if spec['kind'] == 'hang' else (0.0, math.pi / 2, 0.0)
    phases = rng.uniform(0, math.tau, 4)
    yaw = spec.get('yaw', 0.0)
    swing = spec.get('swing', 10.0)
    gust = spec.get('gust', 0.3)
    speed = spec.get('turb_speed', 1.5)
    for f in range(1, total + 1, 4):
        t = f / FPS
        g = (math.sin(t * 0.83 + phases[0]) + 0.6 * math.sin(t * 1.91 + phases[1])
             + 0.3 * math.sin(t * 3.7 + phases[2])) / 1.9
        wind_data.field.strength = spec['wind'] * (1.0 + gust * g)
        wind_data.field.keyframe_insert('strength', frame=f)
        s = math.sin(t * 1.27 + phases[1]) + 0.5 * math.sin(t * 2.9 + phases[3])
        wind_data.rotation_euler = (base[0], base[1], math.radians(yaw + swing * s / 1.5))
        wind_data.keyframe_insert('rotation_euler', frame=f)
        if spec['kind'] == 'hang':
            turb.location = (W * 0.5 + 0.3 * W * math.sin(t * 0.5), 0.2 * W * math.sin(t * 0.7), -t * speed)
        else:
            turb.location = (W * 0.5 + t * speed, 0.3 * H * math.sin(t * 0.7), t * 0.5)
        turb.keyframe_insert('location', frame=f)

    count = len(me.vertices)
    buf = np.empty(count * 3, np.float32)
    out = np.empty((spec['capture'], count, 3), np.float32)
    for f in range(1, total + 1):
        sc.frame_set(f)
        if f <= spec['settle']:
            continue
        dg = bpy.context.evaluated_depsgraph_get()
        ev = ob.evaluated_get(dg)
        ev.data.vertices.foreach_get('co', buf)
        out[f - spec['settle'] - 1] = buf.reshape(-1, 3)
    if not np.isfinite(out).all():
        raise SystemExit('bez simülasyonu patladı: NaN')
    np.save(path, out)
    for o in list(col.objects):
        bpy.data.objects.remove(o)
    bpy.data.collections.remove(col)
    sc.frame_start, sc.frame_end = keep_range[0], keep_range[1]
    sc.frame_set(keep_range[2])
    log(f'bez simüle edildi {time.time() - t0:.0f} sn ->', path)
    return out


def rms(a):
    return float(np.sqrt(np.mean(np.sum(a * a, axis=-1))))


def make_loop(raw, frames, fade=24, step=1):
    """Dikişi en benzer iki anda arar, kalanı köşe uzayında eritir (flag-cloth.py ile aynı)."""
    span = frames * step
    last = raw.shape[0] - span - fade * step - 1
    if last < 1:
        raise SystemExit(f'yakalama penceresi döngüden kısa ({raw.shape[0]} < {span + fade * step + 1})')
    probe = raw[:, ::7]
    best, best_cost = 0, float('inf')
    for a in range(last):
        pose = probe[a + span] - probe[a]
        vel = (probe[a + span + 1] - probe[a + span]) - (probe[a + 1] - probe[a])
        cost = rms(pose) + 6.0 * rms(vel)
        if cost < best_cost:
            best, best_cost = a, cost
    loop = raw[best + np.arange(frames) * step].copy()
    tail = raw[best + span + np.arange(fade) * step]
    for i in range(fade):
        t = (i + 1) / (fade + 1)
        s = t * t * (3 - 2 * t)
        loop[i] = tail[i] * (1 - s) + loop[i] * s
    steps = [rms(loop[(i + 1) % frames] - loop[i]) for i in range(frames)]
    typical = float(np.median(steps[:-1]))
    log(f'bez döngüsü: başlangıç {best}, dikiş {steps[-1]:.4f} / tipik {typical:.4f}')
    return loop


def cloth_grid_faces(cols, rows):
    faces = []
    for j in range(rows):
        for i in range(cols):
            a = j * (cols + 1) + i
            faces.append((a, a + cols + 1, a + cols + 2, a + 1))
    return faces


class Cloth:
    """Döngüdeki bezi sahnede oynatır: her karede köşeler döngünün (f + ofset) anına yazılır.

    `mirror` bezi enine aynalar (iki komşu sancak aynı kıvrımı yapmasın), `uv_flip` dokuyu.
    """

    def __init__(self, name, loop, spec, mat, loc, rot=(0, 0, 0), scale=1.0, offset=0, mirror=False,
                 subsurf=2, thickness=0.0):
        self.loop = loop
        self.offset = offset
        self.mirror = mirror
        cols, rows = spec['cols'], spec['rows']
        us, vs = np.meshgrid(np.linspace(0, 1, cols + 1), np.linspace(0, 1, rows + 1))
        uvs = list(zip(us.ravel(), 1 - vs.ravel()))
        if mirror:
            uvs = [(1 - u, v) for (u, v) in uvs]
        faces = cloth_grid_faces(cols, rows)
        if mirror:
            faces = [tuple(reversed(f)) for f in faces]
        self.obj = mesh_object(name, self._pose(0), faces, mat, uvs=uvs)
        self.obj.location = loc
        self.obj.rotation_euler = rot
        self.obj.scale = (scale, scale, scale)
        if subsurf:
            m = self.obj.modifiers.new('yumusak', 'SUBSURF')
            m.levels = subsurf
            m.render_levels = subsurf
        if thickness:
            s = self.obj.modifiers.new('kalinlik', 'SOLIDIFY')
            s.thickness = thickness
            s.offset = 0.0

    def _pose(self, f):
        p = self.loop[(f + self.offset) % len(self.loop)].copy()
        if self.mirror:
            p[:, 0] = p[:, 0].max() + p[:, 0].min() - p[:, 0]
        return p

    def at(self, f):
        me = self.obj.data
        me.vertices.foreach_set('co', self._pose(f).astype(np.float32).ravel())
        me.update()


def flag_material(name, image_path, fabric='silk', gold_from_image=True, translucency=0.18,
                  emblem_relief=0.35, sheen=0.6, weave_scale=420.0, tint=1.0, alpha=False):
    """Bayrak/sancak bezi: renk resimden; altın sırma resimden ayıklanan maskeyle metal olur.

    Maske: sarı-altın tonlu, doygun ve parlak pikseller. Sırma kabartması parlaklıktan, ince
    dokuma kabartısı gürültüden gelir. Bez ince: arkadan gelen ışığın bir kısmı geçer.
    alpha: dokunun alfası saydamlıktır (saçak iplikleri arası).
    """
    img = bpy.data.images.load(image_path, check_existing=True)
    img.colorspace_settings.name = 'sRGB'
    if alpha:
        img.alpha_mode = 'STRAIGHT'
    mask = None
    if gold_from_image:
        mask = gold_mask_image(img, name + '-maske')
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    p = principled(mat)
    uv = node(nt, 'ShaderNodeTexCoord')
    tex = node(nt, 'ShaderNodeTexImage')
    tex.image = img
    tex.interpolation = 'Cubic'
    tex.extension = 'EXTEND'
    link(nt, uv.outputs['UV'], tex.inputs['Vector'])
    color = tex.outputs['Color']
    if tint != 1.0:
        hsv = node(nt, 'ShaderNodeHueSaturation')
        hsv.inputs['Value'].default_value = tint
        link(nt, color, hsv.inputs['Color'])
        color = hsv.outputs['Color']
    link(nt, color, p.inputs['Base Color'])
    pin(p, ['Sheen Weight', 'Sheen'], sheen)
    pin(p, 'Sheen Roughness', 0.35)
    pin(p, ['Specular IOR Level', 'Specular'], 0.35)
    weave = node(nt, 'ShaderNodeTexNoise')
    weave.inputs['Scale'].default_value = weave_scale
    weave.inputs['Detail'].default_value = 2.0
    link(nt, uv.outputs['UV'], weave.inputs['Vector'])
    height = weave.outputs['Fac']
    if mask is not None:
        mtex = node(nt, 'ShaderNodeTexImage')
        mtex.image = mask
        mtex.interpolation = 'Cubic'
        mtex.extension = 'EXTEND'
        link(nt, uv.outputs['UV'], mtex.inputs['Vector'])
        link(nt, mtex.outputs['Color'], p.inputs['Metallic'])
        link(nt, map_range(nt, mtex.outputs['Color'], 0, 1, 0.62, 0.3), p.inputs['Roughness'])
        # Sırma kabartması: maskenin kendisi + resmin parlaklık ayrıntısı.
        lum = node(nt, 'ShaderNodeRGBToBW')
        link(nt, tex.outputs['Color'], lum.inputs['Color'])
        relief = node(nt, 'ShaderNodeMath', operation='MULTIPLY_ADD')
        link(nt, mtex.outputs['Color'], relief.inputs[0])
        relief.inputs[1].default_value = emblem_relief
        mixw = node(nt, 'ShaderNodeMath', operation='MULTIPLY')
        link(nt, weave.outputs['Fac'], mixw.inputs[0])
        mixw.inputs[1].default_value = 0.25
        link(nt, mixw.outputs[0], relief.inputs[2])
        add = node(nt, 'ShaderNodeMath', operation='MULTIPLY_ADD')
        link(nt, lum.outputs['Val'], add.inputs[0])
        link(nt, mtex.outputs['Color'], add.inputs[1])
        link(nt, relief.outputs[0], add.inputs[2])
        height = add.outputs[0]
    else:
        pin(p, 'Roughness', 0.62)
    b = node(nt, 'ShaderNodeBump')
    b.inputs['Strength'].default_value = 0.35
    b.inputs['Distance'].default_value = 0.004
    link(nt, height, b.inputs['Height'])
    link(nt, b.outputs['Normal'], p.inputs['Normal'])
    out = nt.nodes['Material Output']
    surface = p.outputs[0]
    if translucency > 0:
        tr = node(nt, 'ShaderNodeBsdfTranslucent')
        link(nt, color, tr.inputs['Color'])
        link(nt, b.outputs['Normal'], tr.inputs['Normal'])
        mix = node(nt, 'ShaderNodeMixShader')
        mix.inputs[0].default_value = translucency
        link(nt, p.outputs[0], mix.inputs[1])
        link(nt, tr.outputs[0], mix.inputs[2])
        surface = mix.outputs[0]
    if alpha:
        clear = node(nt, 'ShaderNodeBsdfTransparent')
        cut = node(nt, 'ShaderNodeMixShader')
        link(nt, tex.outputs['Alpha'], cut.inputs[0])
        link(nt, clear.outputs[0], cut.inputs[1])
        link(nt, surface, cut.inputs[2])
        surface = cut.outputs[0]
    link(nt, surface, out.inputs['Surface'])
    return mat


def gold_mask_image(img, name):
    """Resimdeki altın sırmayı ayıklar: ton 25-60°, doygunluk ve parlaklık eşiği; yumuşak."""
    w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    rgba = px.reshape(h, w, 4)
    r, g, b = rgba[..., 0], rgba[..., 1], rgba[..., 2]
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    sat = (mx - mn) / np.maximum(mx, 1e-4)
    hue = np.zeros_like(mx)
    d = np.maximum(mx - mn, 1e-5)
    m = mx == r
    hue[m] = (60 * ((g - b) / d))[m] % 360
    m = mx == g
    hue[m] = (60 * ((b - r) / d) + 120)[m]
    m = mx == b
    hue[m] = (60 * ((r - g) / d) + 240)[m]
    hue_ok = np.clip(1 - np.abs(hue - 42) / 22, 0, 1)
    val_ok = np.clip((mx - 0.28) / 0.2, 0, 1)
    sat_ok = np.clip((sat - 0.25) / 0.2, 0, 1)
    k = hue_ok * val_ok * sat_ok
    out = np.zeros((h, w, 4), np.float32)
    out[..., 0] = out[..., 1] = out[..., 2] = k
    out[..., 3] = 1
    mimg = bpy.data.images.new(name, w, h, alpha=False, float_buffer=True)
    mimg.pixels.foreach_set(out.ravel())
    mimg.colorspace_settings.name = 'Non-Color'
    mimg.pack()
    return mimg


# ------------------------------------------------------------- kare döngüsü ---


def render(sc, opt, period, extra, per_frame=None, prefix='f_'):
    """Kareleri tek tek render eder. --still a,b,... yalnız o kareler (önizleme).

    period: döngünün kare sayısı (N); extra: erime için fazladan kare (F). Toplam N + F.
    """
    out = opt['out']
    os.makedirs(out, exist_ok=True)
    if opt['still']:
        frames = opt['still']
    elif opt['frames']:
        frames = list(range(opt['frames'][0], opt['frames'][1] + 1, opt['every']))
    else:
        frames = list(range(0, period + extra, opt['every']))
    t_start = time.time()
    done = 0
    for f in frames:
        path = os.path.join(out, f'{prefix}{f:04d}.png')
        if os.path.exists(path) and not opt['force']:
            continue
        t0 = time.time()
        if per_frame:
            per_frame(f)
        sc.frame_set(f)
        sc.render.filepath = path
        bpy.ops.render.render(write_still=True)
        done += 1
        log(f'kare {f} {time.time() - t0:.1f} sn (toplam {time.time() - t_start:.0f} sn, {done} kare)')
    log('bitti', out)


def seeded(seed):
    return random.Random(seed)


# ------------------------------------------------------------ ortak biçimler ---


def tube(name, pts, radius, mat, smooth=True, resolution=4):
    """Noktalardan geçen yuvarlak kesitli boru (eğri + kalınlık): kemer, kordon, kol, kaburga."""
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = radius
    cu.bevel_resolution = resolution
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


def fluted_shaft(name, r0, h, flutes=24, depth=0.035, rings=8, mat=None, taper=0.04):
    """Yivli sütun gövdesi: yarım daire oluklar, aralarında düz şerit; hafif şişkinlik."""
    seg = flutes * 8
    bm = bmesh.new()
    rings_v = []
    for k in range(rings + 1):
        z = h * k / rings
        t = z / h
        swell = 1.0 + 0.015 * math.sin(math.pi * t * 0.9) - taper * t
        ring = []
        for s in range(seg):
            th = 2 * math.pi * s / seg
            ph = (s % 8) / 8.0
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
        assign(o, mat)
    return o


def arc_profile(name, profile, r, t0, t1, z, mat, n=96, closed=False):
    """(dr, dz) kesitini yarıçapı r olan yay boyunca çeker: kavisli sıra, korkuluk, korniş.
    dr yarıçapa eklenir (+ dışa), dz z'ye. Açılar radyan, yay t0'dan t1'e."""
    verts, faces = [], []
    m = len(profile)
    for i in range(n + 1):
        t = t0 + (t1 - t0) * i / n
        ct, st = math.cos(t), math.sin(t)
        for (dr, dz) in profile:
            verts.append(((r + dr) * ct, (r + dr) * st, z + dz))
    for i in range(n):
        for j in range(m - 1 + (1 if closed else 0)):
            a = i * m + j
            b = i * m + (j + 1) % m
            faces.append((a, b, b + m, a + m))
    o = mesh_object(name, verts, faces, mat, smooth=False)
    return o


def joined_boxes(name, parts, mats, bevel=0.0):
    """Kutulardan tek ağ (sandalye gibi çok parçalı ama binlerce kopyalanan nesneler için).
    parts: [(boyut, merkez, malzeme_sırası)]; mats: malzeme listesi."""
    bm = bmesh.new()
    for size, center, mi in parts:
        r = bmesh.ops.create_cube(bm, size=1.0)
        vs = r['verts']
        bmesh.ops.scale(bm, vec=size, verts=vs)
        bmesh.ops.translate(bm, vec=center, verts=vs)
        for f in {f for v in vs for f in v.link_faces}:
            f.material_index = mi
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    for mt in mats:
        o.data.materials.append(mt)
    if bevel:
        m = o.modifiers.new('bevel', 'BEVEL')
        m.width = bevel
        m.segments = 2
        m.limit_method = 'ANGLE'
    return o
