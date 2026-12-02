"""Ana menünün malzemesi: sütunun arkasındaki deri levha ve seçili satırın çivisi (2026-11-29).

Kerem: "menüde hala kodla yapılmış menü efektleri ve arka planlar var istemiyorum". Sütun
sahnenin üstünde CSS karartmasıyla (menu-scrim: gradyan + vinyet) okunuyordu; sahnelerin
çoğunda (liman, makas alanı, kıyı tabyası, vadi, tarla yolu) sütunun altı açık gökyüzü ya da
çamurdur, karartma kalkınca yazı okunmaz. Yerine gerçek bir nesne: koyu deri kaplı bir levha
(cilt kapağı gibi: yaldız fileto, pirinç köşelik). Elmas biçimli işaret de gradyan + ışıma
değil, aynı pirinçten çivi. Tek ışık sol üstten, ortografik kamera tepeden, saydam zemin.

    "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b -P scripts/art/bake_menu_ui.py

    assets/ui/menu/levha.webp   808x888, 9 dilim (köşe 120 px): menu.css .mm-column
    assets/ui/menu/civi.webp    64x64: menu.css .mm-item::before, .mm-cta-main::before

Ölçü: 1 birim = 100 px. Yaldız fileto ve köşelik kenardan 120 px'in içinde kalır: 9 dilimin
ortası yalnız deridir, esnetilince desen bozulmaz.
"""
import math
import os

import bpy
import bmesh
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'ui', 'menu')
SUN_DIR = Vector((-0.62, 0.62, 0.8)).normalized()
SAMPLES = int(os.environ.get('MENU_SAMPLES', 160))

PLATE_W, PLATE_H, PLATE_T = 8.0, 8.8, 0.16
MARGIN = 0.04
TOP = PLATE_T / 2


# ------------------------------------------------------------------ sahne ---


def setup_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = 'WEBP'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.image_settings.quality = 94
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'
    scene.cycles.samples = SAMPLES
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
        print('[menu-ui] GPU yok:', err)

    # Kubbe: üst açık, alt koyu. Metal (fileto, köşelik) onu yansıtır; deri neredeyse hiç.
    world = bpy.data.worlds.new('oda')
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
    ramp.color_ramp.elements[0].color = (0.04, 0.04, 0.05, 1)
    ramp.color_ramp.elements[1].color = (0.9, 0.86, 0.78, 1)
    tree.links.new(coord.outputs['Generated'], mapping.inputs['Vector'])
    tree.links.new(mapping.outputs['Vector'], grad.inputs['Vector'])
    tree.links.new(grad.outputs['Fac'], ramp.inputs['Fac'])
    tree.links.new(ramp.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = float(os.environ.get('MENU_WORLD', 0.7))
    tree.links.new(bg.outputs['Background'], out.inputs['Surface'])
    scene.world = world

    sun = bpy.data.lights.new('gunes', 'SUN')
    sun.energy = float(os.environ.get('MENU_SUN', 3.0))
    sun.angle = math.radians(8)
    sun.color = (1.0, 0.95, 0.86)
    sun_obj = bpy.data.objects.new('gunes', sun)
    sun_obj.rotation_euler = SUN_DIR.to_track_quat('Z', 'Y').to_euler()
    scene.collection.objects.link(sun_obj)

    cam = bpy.data.cameras.new('kamera')
    cam.type = 'ORTHO'
    cam_obj = bpy.data.objects.new('kamera', cam)
    cam_obj.location = (0, 0, 20)
    cam.clip_end = 100
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    return scene, cam


# -------------------------------------------------------------- malzemeler ---


def node(tree, kind, **inputs):
    n = tree.nodes.new(kind)
    for key, value in inputs.items():
        n.inputs[key].default_value = value
    return n


def leather():
    """Koyu deri: iri ve ince iki kabarcık deseni (Voronoi kenar uzaklığı) çatlakları oyar,
    geniş bir gürültü rengi ve pürüzü lekeler. Renk lacivert-siyah: oyunun çelik paneliyle akraba."""
    mat = bpy.data.materials.new('deri')
    mat.use_nodes = True
    tree = mat.node_tree
    tree.nodes.clear()
    out = tree.nodes.new('ShaderNodeOutputMaterial')
    bsdf = node(tree, 'ShaderNodeBsdfPrincipled', Metallic=0.0)
    bsdf.inputs['Specular IOR Level'].default_value = 0.1
    coord = tree.nodes.new('ShaderNodeTexCoord')

    def pebbles(scale):
        vor = node(tree, 'ShaderNodeTexVoronoi', Scale=scale, Randomness=0.9)
        vor.feature = 'DISTANCE_TO_EDGE'
        tree.links.new(coord.outputs['Object'], vor.inputs['Vector'])
        rng = node(tree, 'ShaderNodeMapRange')
        rng.interpolation_type = 'SMOOTHSTEP'
        rng.inputs['From Min'].default_value = 0.0
        rng.inputs['From Max'].default_value = 0.22
        tree.links.new(vor.outputs['Distance'], rng.inputs['Value'])
        return rng.outputs['Result']

    fine = pebbles(34.0)
    coarse = pebbles(11.0)
    wrinkle = node(tree, 'ShaderNodeTexNoise', Scale=14.0, Detail=6.0, Roughness=0.6)
    tree.links.new(coord.outputs['Object'], wrinkle.inputs['Vector'])

    mix1 = node(tree, 'ShaderNodeMath')
    mix1.operation = 'MULTIPLY_ADD'
    mix1.inputs[1].default_value = 0.7
    tree.links.new(fine, mix1.inputs[0])
    tree.links.new(coarse, mix1.inputs[2])
    mix2 = node(tree, 'ShaderNodeMath')
    mix2.operation = 'MULTIPLY_ADD'
    mix2.inputs[1].default_value = 0.25
    tree.links.new(wrinkle.outputs['Fac'], mix2.inputs[0])
    tree.links.new(mix1.outputs['Value'], mix2.inputs[2])

    bump = node(tree, 'ShaderNodeBump', Strength=float(os.environ.get('MENU_BUMP', 0.24)), Distance=0.012)
    tree.links.new(mix2.outputs['Value'], bump.inputs['Height'])
    tree.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])

    # Leke: deri hiçbir yerde tek ton değildir; geniş, yumuşak lekeler.
    blot = node(tree, 'ShaderNodeTexNoise', Scale=1.6, Detail=5.0, Roughness=0.55)
    tree.links.new(coord.outputs['Object'], blot.inputs['Vector'])
    tone = tree.nodes.new('ShaderNodeValToRGB')
    tone.color_ramp.elements[0].position = 0.3
    tone.color_ramp.elements[1].position = 0.75
    tone.color_ramp.elements[0].color = (0.0058, 0.0078, 0.0098, 1)
    tone.color_ramp.elements[1].color = (0.0118, 0.0148, 0.0172, 1)
    tree.links.new(blot.outputs['Fac'], tone.inputs['Fac'])
    # Çatlak dipleri bir ton koyu.
    shade = node(tree, 'ShaderNodeMix')
    shade.data_type = 'RGBA'
    shade.blend_type = 'MULTIPLY'
    shade.inputs['Factor'].default_value = 1.0
    crease = node(tree, 'ShaderNodeMapRange')
    crease.inputs['To Min'].default_value = 0.6
    crease.inputs['To Max'].default_value = 1.0
    tree.links.new(fine, crease.inputs['Value'])
    tree.links.new(tone.outputs['Color'], shade.inputs['A'])
    tree.links.new(crease.outputs['Result'], shade.inputs['B'])
    tree.links.new(shade.outputs['Result'], bsdf.inputs['Base Color'])

    rough = node(tree, 'ShaderNodeMapRange')
    rough.inputs['To Min'].default_value = 0.48
    rough.inputs['To Max'].default_value = 0.7
    tree.links.new(blot.outputs['Fac'], rough.inputs['Value'])
    tree.links.new(rough.outputs['Result'], bsdf.inputs['Roughness'])
    tree.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    return mat


def metal(name, color, rough, wear=0.3, scale=26.0, dents=0.0):
    """Eskitilmiş metal: gürültü rengi ve pürüzü hafifçe oynatır (düz bilgisayar pirinci olmasın).
    `dents`: dövülmüş sacın hafif ezikleri; tepeden bakan kamerada düz sac tek renk yansıyordu."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    tree = mat.node_tree
    tree.nodes.clear()
    out = tree.nodes.new('ShaderNodeOutputMaterial')
    bsdf = node(tree, 'ShaderNodeBsdfPrincipled', Metallic=1.0, Roughness=rough)
    if dents:
        hammer = node(tree, 'ShaderNodeTexNoise', Scale=9.0, Detail=4.0, Roughness=0.5)
        bump = node(tree, 'ShaderNodeBump', Strength=dents, Distance=0.05)
        tree.links.new(hammer.outputs['Fac'], bump.inputs['Height'])
        tree.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    tex = node(tree, 'ShaderNodeTexNoise', Scale=scale, Detail=8.0)
    ramp = tree.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = tuple(c * (1 - wear) for c in color) + (1,)
    ramp.color_ramp.elements[1].color = tuple(min(1, c * (1 + wear * 0.35)) for c in color) + (1,)
    tree.links.new(tex.outputs['Fac'], ramp.inputs['Fac'])
    tree.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    rr = node(tree, 'ShaderNodeMapRange')
    rr.inputs['To Min'].default_value = rough * 0.8
    rr.inputs['To Max'].default_value = min(1, rough * 1.45)
    tree.links.new(tex.outputs['Fac'], rr.inputs['Value'])
    tree.links.new(rr.outputs['Result'], bsdf.inputs['Roughness'])
    tree.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    return mat


# -------------------------------------------------------------- yapı taşları ---

PARTS = []


def attach(obj, mat):
    if obj.name not in bpy.context.scene.objects:
        bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.clear()
    obj.data.materials.append(mat)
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


def box(name, size, loc, mat, bev=0.0, segments=3):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bev:
        bevel(obj, bev, segments)
    return attach(obj, mat)


def prism(name, pts, z0, z1, mat, bev=0.0, segments=2):
    """XY çokgeninden dik prizma."""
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
    return attach(obj, mat)


def dome(name, r, height, loc, mat):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=loc, segments=48, ring_count=24)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (1, 1, height / r)
    smooth(obj)
    return attach(obj, mat)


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
    print('[menu-ui]', os.path.relpath(path, ROOT), width, 'x', height, flush=True)
    clear_parts()


# ------------------------------------------------------------------ parçalar ---


def fillet(inset, width, mat, name):
    """Yaldız fileto: levhanın kenarına koşut dört ince şerit, deriden yarım piksel kalkık."""
    w = PLATE_W / 2 - inset
    h = PLATE_H / 2 - inset
    z = TOP + 0.002
    t = 0.01
    bev = min(width * 0.25, 0.003)
    box(f'{name}_t', (2 * w + width, width, t), (0, h, z), mat, bev=bev, segments=2)
    box(f'{name}_b', (2 * w + width, width, t), (0, -h, z), mat, bev=bev, segments=2)
    box(f'{name}_l', (width, 2 * h + width, t), (-w, 0, z), mat, bev=bev, segments=2)
    box(f'{name}_r', (width, 2 * h + width, t), (w, 0, z), mat, bev=bev, segments=2)


def corner(sx, sy, brass, rivet):
    """Pirinç köşelik: deri kapağın köşesini saran üçgen sac, iç kenarı içbükey; bir perçin."""
    leg = 0.8
    lip = 0.018                      # sac kenarı sarar: levhadan bir buçuk piksel taşar
    cx, cy = sx * PLATE_W / 2, sy * PLATE_H / 2
    pts = [(cx + sx * lip, cy + sy * lip), (cx - sx * leg, cy + sy * lip)]
    n = 18
    for i in range(1, n):
        t = i / n
        # İçbükey kenar: ikinci dereceden Bezier, denetim noktası köşeye doğru çekik.
        ax, ay = cx - sx * leg, cy
        bx, by = cx - sx * leg * 0.32, cy - sy * leg * 0.32
        ex, ey = cx, cy - sy * leg
        x = (1 - t) ** 2 * ax + 2 * (1 - t) * t * bx + t * t * ex
        y = (1 - t) ** 2 * ay + 2 * (1 - t) * t * by + t * t * ey
        pts.append((x, y))
    pts.append((cx + sx * lip, cy - sy * leg))
    # Sarma yönü saat yönünün tersi olsun diye işarete göre çevrilir.
    if sx * sy < 0:
        pts.reverse()
    prism(f'kose{sx}{sy}', pts, TOP - 0.03, TOP + 0.035, brass, bev=0.014, segments=3)
    dome(f'percin{sx}{sy}', 0.05, 0.03, (cx - sx * 0.26, cy - sy * 0.26, TOP + 0.03), rivet)


def plate(mats):
    box('levha', (PLATE_W, PLATE_H, PLATE_T), (0, 0, 0), mats['leather'], bev=0.07, segments=6)
    smooth(PARTS[-1])
    fillet(0.30, 0.03, mats['gilt'], 'fileto')
    fillet(0.385, 0.012, mats['gilt'], 'fileto_ic')
    for sx in (-1, 1):
        for sy in (-1, 1):
            corner(sx, sy, mats['brass'], mats['brass_hi'])


def stud(mats):
    """Elmas çivi: kare tabanı 45 derece dönük dört yüzlü piramit, ince bir tabla üstünde."""
    r = 0.42
    prism('tabla', [(r, 0), (0, r), (-r, 0), (0, -r)], 0.0, 0.05, mats['brass'], bev=0.012)
    mesh = bpy.data.meshes.new('tepe')
    bm = bmesh.new()
    rr = r * 0.86
    base = [bm.verts.new(p) for p in ((rr, 0, 0.05), (0, rr, 0.05), (-rr, 0, 0.05), (0, -rr, 0.05))]
    apex = bm.verts.new((0, 0, 0.12))
    for i in range(4):
        bm.faces.new((base[i], base[(i + 1) % 4], apex))
    bm.faces.new(list(reversed(base)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new('tepe', mesh)
    bpy.context.scene.collection.objects.link(obj)
    bevel(obj, 0.012, 2)
    attach(obj, mats['brass'])


def main():
    scene, cam = setup_scene()
    mats = {
        'leather': leather(),
        'gilt': metal('yaldiz', (0.95, 0.68, 0.30), 0.26, wear=0.2, scale=60.0),
        'brass': metal('pirinc', (0.70, 0.50, 0.24), 0.32, wear=0.3, dents=0.18),
        'brass_hi': metal('pirinc_acik', (0.78, 0.58, 0.30), 0.24, wear=0.2),
    }
    only = os.environ.get('MENU_ONLY', '')
    if only in ('', 'levha'):
        plate(mats)
        w = round((PLATE_W + 2 * MARGIN) * 100)
        h = round((PLATE_H + 2 * MARGIN) * 100)
        render(scene, cam, os.path.join(OUT, 'levha.webp'), w, h, PLATE_H + 2 * MARGIN)
    if only in ('', 'civi'):
        stud(mats)
        render(scene, cam, os.path.join(OUT, 'civi.webp'), 64, 64, 1.0)


main()
