"""Oyuncunun mührü: balmumu kalıpları, mühür aleti, gölgesi ve mürekkep damgası (2026-11-29).

Kerem: "imzayı oyuna girerken biz bir kağıda yazalım ya da mühür seçelim; eventi seçince
ÇAAAT diye bassın". Mühür resmi kod boyası değil modeldir (Kerem: kodla efekt web oyunu
hissi veriyor): balmumu gerçek bir yığın, kenarı akmış, ortası basılmış düz bir yüz;
harfi oyun tuvalde aynı ışıkla kabartır (ui/signature.js, yüz yarıçapı FACE_R).
Tek ışık sol üstten (bake_war_ui.py ile aynı güneş), ortografik kamera, saydam zemin.

    "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b -P scripts/art/bake_seals.py

    assets/ui/seal/wax_<biçim>_<renk>.webp   biçim: round, scallop, octagon; 5 renk
    assets/ui/seal/tool.webp                 pirinç mühür ve tornalı ceviz sap (3/4 bakış)
    assets/ui/seal/tool_shadow.webp          aletin kâğıda düşen gölgesi (gölge yakalayıcı)
    assets/ui/seal/ink_ring.webp             mürekkep damgasının halkası (beyaz, alfa = mürekkep)
    assets/ui/seal/ink_grain.webp            mürekkebin kâğıda tutmayan benekleri (alfa maskesi)
"""
import math
import os
import random
import sys

import bpy
import bmesh
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'ui', 'seal')
SUN_DIR = Vector((-0.62, 0.62, 0.8)).normalized()
ORTHO = 2.4          # balmumu karesi: yüz yarıçapı 0.66 → tuvalde 0.275 × en
FACE_R = 0.66
FACE_Z = 0.16
SHADOW_ORTHO = 7.0   # gölge karesi: aletin 3.4 birimlik tuvaline göre ×2.06

WAX = {
    'crimson': (0.42, 0.035, 0.025),
    'green': (0.045, 0.12, 0.06),
    'black': (0.016, 0.015, 0.017),
    'blue': (0.035, 0.06, 0.2),
    'ochre': (0.5, 0.31, 0.06),
}

# ------------------------------------------------------------------ sahne ---


def setup_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = 'WEBP'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.image_settings.quality = 92
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'
    scene.cycles.samples = 80
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 6
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        for kind in ('OPTIX', 'CUDA'):
            try:
                prefs.compute_device_type = kind
                prefs.get_devices()
                if any(d.type == kind for d in prefs.devices):
                    for d in prefs.devices:
                        d.use = d.type == kind
                    scene.cycles.device = 'GPU'
                    break
            except TypeError:
                continue
    except Exception as err:
        print('[seal] GPU yok:', err)

    world = bpy.data.worlds.new('room')
    world.use_nodes = True
    tree = world.node_tree
    tree.nodes.clear()
    out = tree.nodes.new('ShaderNodeOutputWorld')
    bg = tree.nodes.new('ShaderNodeBackground')
    grad = tree.nodes.new('ShaderNodeTexGradient')
    coord = tree.nodes.new('ShaderNodeTexCoord')
    ramp = tree.nodes.new('ShaderNodeValToRGB')
    mapping = tree.nodes.new('ShaderNodeMapping')
    mapping.inputs['Rotation'].default_value = (0, math.radians(-90), 0)
    ramp.color_ramp.elements[0].color = (0.05, 0.05, 0.06, 1)
    ramp.color_ramp.elements[1].color = (0.9, 0.86, 0.78, 1)
    tree.links.new(coord.outputs['Generated'], mapping.inputs['Vector'])
    tree.links.new(mapping.outputs['Vector'], grad.inputs['Vector'])
    tree.links.new(grad.outputs['Fac'], ramp.inputs['Fac'])
    tree.links.new(ramp.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 0.55
    tree.links.new(bg.outputs['Background'], out.inputs['Surface'])
    scene.world = world

    sun = bpy.data.lights.new('sun', 'SUN')
    sun.energy = 3.2
    sun.angle = math.radians(6)
    sun.color = (1.0, 0.95, 0.86)
    sun_obj = bpy.data.objects.new('sun', sun)
    sun_obj.rotation_euler = SUN_DIR.to_track_quat('Z', 'Y').to_euler()
    scene.collection.objects.link(sun_obj)

    cam = bpy.data.cameras.new('cam')
    cam.type = 'ORTHO'
    cam_obj = bpy.data.objects.new('cam', cam)
    cam_obj.location = (0, 0, 20)
    cam.clip_end = 100
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    return scene, cam, cam_obj


# -------------------------------------------------------------- malzemeler ---

MATS = {}


def material(name, color, metallic, rough, noise=0.0, scale=18.0, sss=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    tree = mat.node_tree
    tree.nodes.clear()
    out = tree.nodes.new('ShaderNodeOutputMaterial')
    bsdf = tree.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = rough
    if sss:
        # Balmumu ışığı biraz içine alır: kenarı sert plastik gibi değil, yumuşak.
        for key in ('Subsurface Weight', 'Subsurface'):
            if key in bsdf.inputs:
                bsdf.inputs[key].default_value = sss
                break
        if 'Subsurface Radius' in bsdf.inputs:
            bsdf.inputs['Subsurface Radius'].default_value = (0.08, 0.03, 0.02)
    if noise:
        tex = tree.nodes.new('ShaderNodeTexNoise')
        tex.inputs['Scale'].default_value = scale
        tex.inputs['Detail'].default_value = 8
        cr = tree.nodes.new('ShaderNodeValToRGB')
        cr.color_ramp.elements[0].color = tuple(c * (1 - noise) for c in color) + (1,)
        cr.color_ramp.elements[1].color = tuple(min(1, c * (1 + noise * 0.4)) for c in color) + (1,)
        tree.links.new(tex.outputs['Fac'], cr.inputs['Fac'])
        tree.links.new(cr.outputs['Color'], bsdf.inputs['Base Color'])
        rr = tree.nodes.new('ShaderNodeMapRange')
        rr.inputs['To Min'].default_value = rough * 0.75
        rr.inputs['To Max'].default_value = min(1, rough * 1.5)
        tree.links.new(tex.outputs['Fac'], rr.inputs['Value'])
        tree.links.new(rr.outputs['Result'], bsdf.inputs['Roughness'])
    tree.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    MATS[name] = mat
    return mat


def ink_material(name, grain_only=False):
    """Mürekkep: beyaz ışıma, alfa = halka maskesi × kâğıda tutma (gürültü eşiği)."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.blend_method = 'BLEND' if hasattr(mat, 'blend_method') else None
    tree = mat.node_tree
    tree.nodes.clear()
    out = tree.nodes.new('ShaderNodeOutputMaterial')
    emit = tree.nodes.new('ShaderNodeEmission')
    emit.inputs['Color'].default_value = (1, 1, 1, 1)
    emit.inputs['Strength'].default_value = 1.0
    transp = tree.nodes.new('ShaderNodeBsdfTransparent')
    mix = tree.nodes.new('ShaderNodeMixShader')
    noise = tree.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 90.0
    noise.inputs['Detail'].default_value = 12
    noise.inputs['Roughness'].default_value = 0.7
    coarse = tree.nodes.new('ShaderNodeTexNoise')
    coarse.inputs['Scale'].default_value = 7.0
    coarse.inputs['Detail'].default_value = 3
    add = tree.nodes.new('ShaderNodeMath')
    add.operation = 'MULTIPLY_ADD'
    add.inputs[1].default_value = 0.55
    tree.links.new(coarse.outputs['Fac'], add.inputs[0])
    tree.links.new(noise.outputs['Fac'], add.inputs[2])
    ramp = tree.nodes.new('ShaderNodeValToRGB')
    # Kâğıdın lifinde mürekkep tutmaz: ince benekler, kenarı aşınmış.
    ramp.color_ramp.elements[0].position = 0.62 if not grain_only else 0.56
    ramp.color_ramp.elements[0].color = (0, 0, 0, 1)
    ramp.color_ramp.elements[1].position = 0.8 if not grain_only else 0.74
    ramp.color_ramp.elements[1].color = (1, 1, 1, 1)
    tree.links.new(add.outputs['Value'], ramp.inputs['Fac'])
    inv = tree.nodes.new('ShaderNodeMath')
    inv.operation = 'SUBTRACT'
    inv.inputs[0].default_value = 1.0
    tree.links.new(ramp.outputs['Color'], inv.inputs[1])
    tree.links.new(inv.outputs['Value'], mix.inputs['Fac'])
    tree.links.new(transp.outputs['BSDF'], mix.inputs[1])
    tree.links.new(emit.outputs['Emission'], mix.inputs[2])
    tree.links.new(mix.outputs['Shader'], out.inputs['Surface'])
    MATS[name] = mat
    return mat


def make_materials():
    for key, rgb in WAX.items():
        material(f'wax_{key}', rgb, 0.0, 0.3, noise=0.18, scale=5.0, sss=0.12)
    material('brass', (0.70, 0.52, 0.27), 1.0, 0.34, noise=0.35)
    material('brass_dark', (0.34, 0.25, 0.13), 1.0, 0.5, noise=0.4, scale=30)
    material('walnut', (0.13, 0.065, 0.032), 0.0, 0.42, noise=0.45, scale=9)
    ink_material('ink')
    ink_material('grain', grain_only=True)


# -------------------------------------------------------------- yapı taşları ---

PARTS = []


def link(obj, mat):
    if obj.name not in bpy.context.scene.objects:
        bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.clear()
    obj.data.materials.append(MATS[mat])
    PARTS.append(obj)
    return obj


def bevel(obj, width, segments=3):
    mod = obj.modifiers.new('bevel', 'BEVEL')
    mod.width = width
    mod.segments = segments
    mod.limit_method = 'ANGLE'
    return obj


def smooth(obj):
    for poly in obj.data.polygons:
        poly.use_smooth = True
    return obj


def cyl(name, r, depth, loc, mat, verts=96, rot=(0, 0, 0), bev=0.02, r2=None):
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc, rotation=rot)
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r2, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    if bev:
        bevel(obj, bev)
    smooth(obj)
    return link(obj, mat)


def torus(name, major, minor, loc, mat, scale_z=1.0):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, location=loc,
                                     major_segments=128, minor_segments=16)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (1, 1, scale_z)
    smooth(obj)
    return link(obj, mat)


def sphere(name, r, loc, mat, sz=1.0):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=loc, segments=48, ring_count=24)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (1, 1, sz)
    smooth(obj)
    return link(obj, mat)


def prism(name, pts, z0, z1, mat, bev=0.015, segments=2):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bottom = [bm.verts.new((x, y, z0)) for x, y in pts]
    top = [bm.verts.new((x, y, z1)) for x, y in pts]
    bm.faces.new(top)
    bm.faces.new(list(reversed(bottom)))
    n = len(pts)
    for i in range(n):
        bm.faces.new((bottom[i], bottom[(i + 1) % n], top[(i + 1) % n], top[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if bev:
        bevel(obj, bev, segments)
    return link(obj, mat)


def flat(name, pts, z, mat):
    """Kalınlıksız düz çokgen (mürekkep katmanı)."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    verts = [bm.verts.new((x, y, z)) for x, y in pts]
    bm.faces.new(verts)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    return link(obj, mat)


def ring_mesh(name, r_out, r_in, z, mat, n=180):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    outer = [bm.verts.new((math.cos(i * math.tau / n) * r_out, math.sin(i * math.tau / n) * r_out, z)) for i in range(n)]
    inner = [bm.verts.new((math.cos(i * math.tau / n) * r_in, math.sin(i * math.tau / n) * r_in, z)) for i in range(n)]
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((outer[i], outer[j], inner[j], inner[i]))
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    return link(obj, mat)


def clear_parts():
    for obj in PARTS:
        bpy.data.objects.remove(obj, do_unlink=True)
    PARTS.clear()


def render(scene, cam, path, width, height, ortho):
    cam.ortho_scale = ortho
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.filepath = path
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print('[seal]', os.path.relpath(path, ROOT), width, 'x', height)
    clear_parts()


# -------------------------------------------------------------------- balmumu ---


def wax_puddle(mat, seed):
    """Dökülen balmumu: dalgalı kenarlı yığın, bir iki yana akmış dil, yuvarlatılmış omuz."""
    rnd = random.Random(seed)
    n = 128
    ph = [rnd.uniform(0, math.tau) for _ in range(5)]
    pts = []
    for i in range(n):
        a = i * math.tau / n
        r = 0.97 + 0.05 * math.sin(a * 4 + ph[0]) + 0.03 * math.sin(a * 7 + ph[1]) + 0.018 * math.sin(a * 15 + ph[2])
        pts.append((math.cos(a) * r, math.sin(a) * r))
    disc = prism('wax', pts, 0, FACE_Z, mat, bev=0.085, segments=6)
    smooth(disc)
    # Akmış diller: kenardan taşan küçük yassı damlalar.
    for k in range(3):
        a = ph[3] + k * rnd.uniform(1.6, 2.4)
        d = rnd.uniform(0.86, 0.96)
        r = rnd.uniform(0.12, 0.2)
        drop = []
        for i in range(48):
            b = i * math.tau / 48
            drop.append((math.cos(a) * d + math.cos(b) * r * 1.3, math.sin(a) * d + math.sin(b) * r))
        lip = prism(f'lip{k}', drop, 0, FACE_Z * 0.55, mat, bev=0.05, segments=4)
        smooth(lip)


def face_round(mat):
    torus('rim', 0.74, 0.055, (0, 0, FACE_Z + 0.005), mat, scale_z=0.75)
    cyl('face', FACE_R, 0.05, (0, 0, FACE_Z - 0.01), mat, bev=0.015)


def face_scallop(mat):
    # Boncuk dizili kenar: 22 yarım küre, yüzün çevresinde.
    for i in range(22):
        a = i * math.tau / 22
        sphere(f'bead{i}', 0.062, (math.cos(a) * 0.76, math.sin(a) * 0.76, FACE_Z + 0.005), mat, sz=0.7)
    torus('rim', FACE_R + 0.02, 0.025, (0, 0, FACE_Z + 0.004), mat, scale_z=0.8)
    cyl('face', FACE_R, 0.05, (0, 0, FACE_Z - 0.01), mat, bev=0.015)


def face_octagon(mat):
    def octagon(r, rot=math.pi / 8):
        return [(math.cos(rot + i * math.tau / 8) * r, math.sin(rot + i * math.tau / 8) * r) for i in range(8)]
    outer = prism('oct_out', octagon(0.8), FACE_Z - 0.02, FACE_Z + 0.04, mat, bev=0.02)
    cut = prism('oct_cut', octagon(FACE_R / math.cos(math.pi / 8) * 0.98), FACE_Z - 0.1, FACE_Z + 0.2, mat, bev=0)
    cut.hide_render = True
    mod = outer.modifiers.new('hole', 'BOOLEAN')
    mod.object = cut
    mod.operation = 'DIFFERENCE'
    outer.modifiers.move(len(outer.modifiers) - 1, 0)
    prism('face', octagon(FACE_R / math.cos(math.pi / 8) * 0.98), FACE_Z - 0.035, FACE_Z + 0.005, mat, bev=0.01)


SHAPES = {'round': face_round, 'scallop': face_scallop, 'octagon': face_octagon}


# --------------------------------------------------------------------- alet ---


def seal_tool(z0=0.0):
    """Masa mührü: pirinç kalıp, boğaz halkası, tornalı ceviz sap."""
    cyl('die', 0.72, 0.26, (0, 0, z0 + 0.13), 'brass', bev=0.04)
    cyl('die_lip', 0.75, 0.05, (0, 0, z0 + 0.03), 'brass_dark', bev=0.015)
    cyl('neck', 0.42, 0.32, (0, 0, z0 + 0.42), 'brass', r2=0.2, bev=0.03)
    torus('collar', 0.21, 0.05, (0, 0, z0 + 0.6), 'brass_dark')
    cyl('stem', 0.17, 0.5, (0, 0, z0 + 0.86), 'walnut', r2=0.14, bev=0.02)
    sphere('bulb', 0.38, (0, 0, z0 + 1.35), 'walnut', sz=1.25)
    cyl('waist', 0.2, 0.18, (0, 0, z0 + 1.86), 'walnut', bev=0.02)
    sphere('knob', 0.3, (0, 0, z0 + 2.1), 'walnut', sz=0.9)


def tool_camera(cam_obj, tilt_deg=34):
    """3/4 bakış: aleti yandan-üstten gösterir; ortografik kalır."""
    tilt = math.radians(tilt_deg)
    dist = 20
    cam_obj.location = (0, -math.sin(tilt) * dist, math.cos(tilt) * dist + 1.0)
    cam_obj.rotation_euler = (tilt, 0, 0)


# ----------------------------------------------------------------- mürekkep ---


def ink_ring():
    """Bakanlık damgası: çift halka, aralarında nokta dizisi, ince iç çember. Ortası boş."""
    z = 0
    ring_mesh('outer', 1.0, 0.93, z, 'ink')
    ring_mesh('outer2', 0.89, 0.865, z, 'ink')
    ring_mesh('inner', 0.69, 0.665, z, 'ink')
    for i in range(36):
        a = i * math.tau / 36
        pts = [(math.cos(a) * 0.78 + math.cos(b) * 0.035, math.sin(a) * 0.78 + math.sin(b) * 0.035)
               for b in [k * math.tau / 16 for k in range(16)]]
        flat(f'dot{i}', pts, z, 'ink')


def grain_sheet():
    flat('sheet', [(-1.2, -1.2), (1.2, -1.2), (1.2, 1.2), (-1.2, 1.2)], 0, 'grain')


def main():
    only = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    want = (lambda name: not only or name in only)
    scene, cam, cam_obj = setup_scene()
    make_materials()
    for shape, build in (SHAPES.items() if want('wax') else []):
        for color in WAX:
            mat = f'wax_{color}'
            wax_puddle(mat, seed=hash(shape) % 97 + 3)
            build(mat)
            render(scene, cam, os.path.join(OUT, f'wax_{shape}_{color}.webp'), 256, 256, ORTHO)

    # Alet ve gölgesi: alet kameradan gizlenip gölge yakalayıcıya gölgesini düşürür.
    if want('tool'):
        tool_camera(cam_obj)
        seal_tool()
        render(scene, cam, os.path.join(OUT, 'tool.webp'), 240, 360, 3.4)
        cam_obj.location = (0, 0, 20)
        cam_obj.rotation_euler = (0, 0, 0)
    if want('shadow'):
        # Aletin ekseni karenin ortasında (oyun gölgeyi oraya hizalar); gölge sağ alta uzanır,
        # sığsın diye kare geniş (SHADOW_ORTHO birimi).
        seal_tool(z0=0.35)
        for obj in PARTS:
            obj.visible_camera = False
        bpy.ops.mesh.primitive_plane_add(size=12, location=(0, 0, 0))
        catcher = bpy.context.active_object
        catcher.is_shadow_catcher = True
        PARTS.append(catcher)
        render(scene, cam, os.path.join(OUT, 'tool_shadow.webp'), 384, 384, SHADOW_ORTHO)

    # Mürekkep: Standard görünüm, ışıma 1 → beyaz; alfa mürekkebin kendisi.
    if want('ink'):
        ink_ring()
        render(scene, cam, os.path.join(OUT, 'ink_ring.webp'), 256, 256, ORTHO)
        grain_sheet()
        render(scene, cam, os.path.join(OUT, 'ink_grain.webp'), 256, 256, ORTHO)


main()
