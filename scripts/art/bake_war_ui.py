"""Savaş odası ve olay kartının arayüz parçaları: Blender'da pişirilir (2026-11-28).

Kerem: "arayüzdeki yapay zekalığı söküp atmamız gerekli. gerekirse ikonları 3d blenderde
yap". Gösterge, ibre, madalyon, mühür, tuş ve levha üretilmiş resim değil modeldir: tek
malzeme seti (eskitilmiş pirinç + koyu çelik; mühürde mum), tek ışık sol üstten, ortografik
kamera tepeden, saydam zemin. Çıktı doğrudan WEBP:

    "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b -P scripts/art/bake_war_ui.py

    assets/ui/war/   rail, pointer, m_losses, m_held, m_battles, m_weeks, m_siege, m_allies
    assets/ui/event/ seal_red, seal_dark, key_cap, name_plate
"""
import math
import os
import random

import bpy
import bmesh
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SUN_DIR = Vector((-0.62, 0.62, 0.8)).normalized()   # sol üst, kameraya doğru eğik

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
    scene.cycles.samples = 96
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
    except Exception as err:  # GPU yoksa işlemci aynı görüntüyü verir, yalnız yavaş
        print('[war-ui] GPU yok:', err)

    # Dünya: metal bir şey yansıtsın diye üstte açık, altta koyu bir kubbe (tek ışık güneştir).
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
    return scene, cam


# -------------------------------------------------------------- malzemeler ---

MATS = {}


def material(name, color, metallic, rough, noise=0.0, scale=18.0):
    """Principled + isteğe bağlı aşınma: gürültü pürüzlülüğü ve rengi hafifçe oynatır."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    tree = mat.node_tree
    tree.nodes.clear()
    out = tree.nodes.new('ShaderNodeOutputMaterial')
    bsdf = tree.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = rough
    if noise:
        tex = tree.nodes.new('ShaderNodeTexNoise')
        tex.inputs['Scale'].default_value = scale
        tex.inputs['Detail'].default_value = 8
        ramp = tree.nodes.new('ShaderNodeValToRGB')
        ramp.color_ramp.elements[0].color = tuple(c * (1 - noise) for c in color) + (1,)
        ramp.color_ramp.elements[1].color = tuple(min(1, c * (1 + noise * 0.4)) for c in color) + (1,)
        tree.links.new(tex.outputs['Fac'], ramp.inputs['Fac'])
        tree.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
        rr = tree.nodes.new('ShaderNodeMapRange')
        rr.inputs['To Min'].default_value = rough * 0.75
        rr.inputs['To Max'].default_value = min(1, rough * 1.5)
        tree.links.new(tex.outputs['Fac'], rr.inputs['Value'])
        tree.links.new(rr.outputs['Result'], bsdf.inputs['Roughness'])
    tree.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    return mat


def make_materials():
    MATS['brass'] = material('brass', (0.70, 0.52, 0.27), 1.0, 0.36, noise=0.35)
    MATS['brass_dark'] = material('brass_dark', (0.34, 0.25, 0.13), 1.0, 0.55, noise=0.4, scale=30)
    MATS['steel'] = material('steel', (0.055, 0.07, 0.09), 0.85, 0.5, noise=0.3, scale=40)
    MATS['wax_red'] = material('wax_red', (0.42, 0.035, 0.025), 0.0, 0.28, noise=0.2, scale=6)
    MATS['wax_dark'] = material('wax_dark', (0.06, 0.1, 0.065), 0.0, 0.3, noise=0.2, scale=6)
    MATS['black'] = material('black', (0.012, 0.012, 0.014), 0.0, 0.12)
    MATS['chrome'] = material('chrome', (0.78, 0.78, 0.76), 1.0, 0.16)


# -------------------------------------------------------------- yapı taşları ---

PARTS = []


def link(obj, mat):
    bpy.context.scene.collection.objects.link(obj) if obj.name not in bpy.context.scene.objects else None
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


def box(name, size, loc, mat, rot=0.0, bev=0.02):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=(0, 0, rot))
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bev:
        bevel(obj, bev)
    return link(obj, mat)


def cyl(name, r, depth, loc, mat, verts=64, rot=(0, 0, 0), bev=0.02, r2=None):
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
                                     major_segments=96, minor_segments=16)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (1, 1, scale_z)
    smooth(obj)
    return link(obj, mat)


def dome(name, r, height, loc, mat, sy=1.0):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=loc, segments=48, ring_count=24)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (1, sy, height / r)
    smooth(obj)
    return link(obj, mat)


def prism(name, pts, z0, z1, mat, bev=0.015):
    """XY çokgeninden dik prizma (yıldız, ok ucu, bayrak bezi)."""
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
        bevel(obj, bev, 2)
    return link(obj, mat)


def sabre(name, angle, z, mat, length=1.25, scale=1.0):
    """Kavisli kılıç: incelen kavisli bıçak + kabze + siper; merkez başlangıçta."""
    pts_l, pts_r = [], []
    n = 24
    for i in range(n + 1):
        t = i / n
        x = (t - 0.5) * length
        y = 0.12 * math.sin(t * math.pi * 0.9) - 0.04
        w = 0.085 * (1 - t * 0.7)
        pts_l.append((x, y + w))
        pts_r.append((x, y - w * 0.35))
    blade = prism(name + '_blade', pts_l + list(reversed(pts_r)), z, z + 0.07, mat, bev=0.015)
    grip = box(name + '_grip', (0.26, 0.07, 0.07), (-length * 0.5 - 0.12, -0.04, z + 0.035), mat, bev=0.015)
    guard = box(name + '_guard', (0.05, 0.24, 0.06), (-length * 0.5 + 0.01, -0.04, z + 0.04), mat, bev=0.015)
    for obj in (blade, grip, guard):
        obj.location = Vector(obj.location) * scale
        obj.scale = (scale, scale, 1)
        obj.rotation_euler = (0, 0, 0)
    # Üçünü başlangıç etrafında döndür.
    for obj in (blade, grip, guard):
        p = Vector(obj.location)
        c, s = math.cos(angle), math.sin(angle)
        obj.location = (p.x * c - p.y * s, p.x * s + p.y * c, p.z)
        obj.rotation_euler = (0, 0, angle)
    return (blade, grip, guard)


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
    print('[war-ui]', os.path.relpath(path, ROOT), width, 'x', height)
    clear_parts()


# ------------------------------------------------------------------ parçalar ---


def coin(field='brass_dark'):
    """Tırtıllı pirinç sikke: kenar, çukur zemin, iç halka. Kabartma z 0.16'dan başlar."""
    cyl('coin', 1.0, 0.2, (0, 0, 0), 'brass', verts=128, bev=0.05)
    cyl('field', 0.8, 0.06, (0, 0, 0.1), field, verts=128, bev=0.01)
    torus('inner', 0.8, 0.03, (0, 0, 0.12), 'brass')
    # Tırtıl: kenarda 90 ince çentik.
    for i in range(90):
        a = i * math.tau / 90
        box(f'knurl{i}', (0.07, 0.022, 0.18), (math.cos(a) * 0.985, math.sin(a) * 0.985, 0), 'brass_dark', rot=a, bev=0)


def emblem_losses():
    z = 0.12
    box('cross_v', (0.16, 1.1, 0.08), (-0.1, 0.02, z), 'brass', bev=0.02)
    box('cross_h', (0.72, 0.15, 0.08), (-0.1, 0.28, z + 0.005), 'brass', bev=0.02)
    # Haç kolunun ucunda asılı miğfer (kubbe + siper).
    dome('helmet', 0.17, 0.09, (0.25, 0.08, z + 0.06), 'brass')
    cyl('brim', 0.22, 0.025, (0.25, 0.05, z + 0.05), 'brass', bev=0.008)
    dome('mound', 0.5, 0.06, (-0.1, -0.52, z), 'brass', sy=0.24)


def emblem_held():
    z = 0.12
    cyl('pole', 0.045, 1.15, (-0.32, 0.02, z + 0.04), 'brass', verts=24, rot=(math.pi / 2, 0, 0), bev=0)
    dome('finial', 0.07, 0.07, (-0.32, 0.6, z + 0.05), 'brass')
    pts = []
    n = 16
    for i in range(n + 1):
        t = i / n
        pts.append((-0.28 + t * 0.72, 0.52 + 0.05 * math.sin(t * math.tau * 1.2)))
    for i in range(n, -1, -1):
        t = i / n
        pts.append((-0.28 + t * 0.72, 0.1 + 0.05 * math.sin(t * math.tau * 1.2 + 0.6)))
    prism('cloth', pts, z, z + 0.06, 'brass')
    dome('mound', 0.45, 0.07, (-0.28, -0.52, z), 'brass', sy=0.24)


def emblem_battles():
    sabre('s1', math.radians(42), 0.12, 'brass')
    sabre('s2', math.radians(138), 0.15, 'brass')
    # Ikinci kılıcın bıçağı aynalı kavissin diye y ekseninde çevrilir.
    for obj in PARTS[-3:]:
        obj.scale = (obj.scale[0], -obj.scale[1], obj.scale[2])


def emblem_weeks():
    z = 0.12
    box('top', (0.7, 0.1, 0.07), (0, 0.55, z), 'brass')
    box('bot', (0.7, 0.1, 0.07), (0, -0.55, z), 'brass')
    for x in (-0.3, 0.3):
        cyl(f'post{x}', 0.03, 1.0, (x, 0, z + 0.03), 'brass', verts=16, rot=(math.pi / 2, 0, 0), bev=0)
    prism('glass_t', [(-0.24, 0.48), (0.24, 0.48), (0.03, 0.02), (-0.03, 0.02)], z, z + 0.05, 'brass_dark', bev=0.01)
    prism('glass_b', [(-0.03, -0.02), (0.03, -0.02), (0.24, -0.48), (-0.24, -0.48)], z, z + 0.05, 'brass_dark', bev=0.01)
    prism('sand', [(-0.02, -0.1), (0.02, -0.1), (0.18, -0.46), (-0.18, -0.46)], z + 0.03, z + 0.07, 'brass', bev=0.01)


def emblem_siege():
    z = 0.12
    cyl('barrel', 0.13, 0.95, (0.1, 0.1, z + 0.08), 'brass', verts=32, rot=(0, math.pi / 2, math.radians(18)), r2=0.09, bev=0.01)
    torus('wheel', 0.24, 0.035, (-0.12, -0.12, z + 0.03), 'brass')
    for i in range(6):
        a = i * math.pi / 6
        box(f'spoke{i}', (0.44, 0.03, 0.03), (-0.12, -0.12, z + 0.03), 'brass', rot=a, bev=0)
    dome('hub', 0.06, 0.05, (-0.12, -0.12, z + 0.05), 'brass')
    box('trail', (0.6, 0.09, 0.05), (-0.42, -0.3, z), 'brass', rot=math.radians(28))


def emblem_allies():
    z = 0.12
    torus('ring_a', 0.3, 0.06, (-0.17, 0, z + 0.04), 'brass', scale_z=0.6)
    torus('ring_b', 0.3, 0.06, (0.17, 0, z + 0.06), 'brass', scale_z=0.6)
    dome('stud', 0.06, 0.04, (0, 0.5, z), 'brass')
    dome('stud2', 0.06, 0.04, (0, -0.5, z), 'brass')


def part_rail():
    """Cephe çubuğu: koyu çelik oluk, perçinli pirinç çerçeve, iki uçta yuvarlak başlık."""
    frame = box('frame', (10.0, 1.0, 0.16), (0, 0, 0), 'brass', bev=0.04)
    cut = box('cut', (9.3, 0.62, 0.3), (0, 0, 0.12), 'steel', bev=0)
    cut.hide_render = True
    mod = frame.modifiers.new('slot', 'BOOLEAN')
    mod.object = cut
    mod.operation = 'DIFFERENCE'
    frame.modifiers.move(len(frame.modifiers) - 1, 0)
    box('slot', (9.32, 0.64, 0.08), (0, 0, 0.0), 'steel', bev=0)
    for x in (-5.0, 5.0):
        cyl(f'cap{x}', 0.62, 0.2, (x, 0, 0.01), 'brass', verts=64, bev=0.05)
        dome(f'boss{x}', 0.26, 0.12, (x, 0, 0.1), 'brass')
    for i in range(11):
        x = -4.2 + i * 0.84
        for y in (0.405, -0.405):
            dome(f'rivet{i}{y}', 0.05, 0.035, (x, y, 0.08), 'brass_dark')
    prism('notch', [(-0.12, 0.5), (0.12, 0.5), (0, 0.3)], 0.06, 0.1, 'brass_dark', bev=0.005)


def part_pointer():
    cyl('pivot', 0.36, 0.18, (0, 1.5, 0.05), 'brass', verts=64, bev=0.04)
    dome('boss', 0.2, 0.12, (0, 1.5, 0.14), 'brass_dark')
    prism('shaft', [(-0.09, 1.3), (0.09, 1.3), (0.06, -0.8), (-0.06, -0.8)], 0, 0.1, 'brass', bev=0.02)
    prism('head', [(-0.3, -0.75), (0.3, -0.75), (0, -1.75)], 0, 0.12, 'brass', bev=0.025)


def wax_disc(mat, seed):
    rnd = random.Random(seed)
    n = 96
    phases = [rnd.uniform(0, math.tau) for _ in range(4)]
    pts = []
    for i in range(n):
        a = i * math.tau / n
        r = 1.0 + 0.045 * math.sin(a * 5 + phases[0]) + 0.03 * math.sin(a * 9 + phases[1]) + 0.02 * math.sin(a * 17 + phases[2])
        pts.append((math.cos(a) * r, math.sin(a) * r))
    disc = prism('wax', pts, 0, 0.16, mat, bev=0.09)
    disc.modifiers['bevel'].segments = 6
    smooth(disc)
    # Basılan damga: çukur halka ve kalkık iç alan.
    torus('rim', 0.72, 0.05, (0, 0, 0.17), mat, scale_z=0.8)
    cyl('face', 0.66, 0.06, (0, 0, 0.15), mat, verts=96, bev=0.02)


def part_seal_red():
    wax_disc('wax_red', 3)
    star = []
    for k in range(10):
        a = math.pi / 2 + k * math.pi / 5
        r = 0.46 if k % 2 == 0 else 0.19
        star.append((math.cos(a) * r, math.sin(a) * r))
    prism('star', star, 0.17, 0.3, 'wax_red', bev=0.03)


def part_seal_dark():
    wax_disc('wax_dark', 7)
    for obj in sabre('a', math.radians(45), 0.18, 'wax_dark', length=1.0, scale=0.9):
        pass
    for obj in sabre('b', math.radians(135), 0.19, 'wax_dark', length=1.0, scale=0.9):
        pass
    for obj in PARTS[-3:]:
        obj.scale = (obj.scale[0], -obj.scale[1], obj.scale[2])


def part_key_cap():
    torus('ring', 0.92, 0.09, (0, 0, 0.06), 'chrome', scale_z=0.9)
    cyl('skirt', 0.95, 0.12, (0, 0, -0.02), 'chrome', verts=96, bev=0.03)
    cyl('top', 0.86, 0.06, (0, 0, 0.07), 'black', verts=96, bev=0.02)


def part_name_plate():
    box('plate', (3.0, 1.0, 0.1), (0, 0, 0), 'brass', bev=0.05)
    box('panel', (2.5, 0.62, 0.04), (0, 0, 0.06), 'brass_dark', bev=0.01)
    for x in (-1.32, 1.32):
        for y in (0.33, -0.33):
            dome(f'screw{x}{y}', 0.075, 0.04, (x, y, 0.06), 'brass')
            box(f'slot{x}{y}', (0.12, 0.018, 0.02), (x, y, 0.1), 'brass_dark', rot=math.radians(30 + 40 * x * y), bev=0)


def main():
    scene, cam = setup_scene()
    make_materials()
    war = os.path.join(ROOT, 'assets', 'ui', 'war')
    event = os.path.join(ROOT, 'assets', 'ui', 'event')
    part_rail()
    render(scene, cam, os.path.join(war, 'rail.webp'), 1400, 175, 11.6)
    part_pointer()
    render(scene, cam, os.path.join(war, 'pointer.webp'), 150, 400, 3.8)
    for name, emblem in (('m_losses', emblem_losses), ('m_held', emblem_held), ('m_battles', emblem_battles),
                         ('m_weeks', emblem_weeks), ('m_siege', emblem_siege), ('m_allies', emblem_allies)):
        coin()
        emblem()
        render(scene, cam, os.path.join(war, f'{name}.webp'), 200, 200, 2.12)
    part_seal_red()
    render(scene, cam, os.path.join(event, 'seal_red.webp'), 300, 300, 2.3)
    part_seal_dark()
    render(scene, cam, os.path.join(event, 'seal_dark.webp'), 300, 300, 2.3)
    part_key_cap()
    render(scene, cam, os.path.join(event, 'key_cap.webp'), 140, 140, 2.1)
    part_name_plate()
    render(scene, cam, os.path.join(event, 'name_plate.webp'), 480, 170, 3.2)


main()
