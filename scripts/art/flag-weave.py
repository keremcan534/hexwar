# Bayrak yününün DOKUMA karosu: Blender Cycles ile pişer, künye bayrağının kaynağına
# `overlay` ile biner (src/render/flagWave.js `WEAVE_TILE`).
#
#   "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b -P scripts/art/flag-weave.py
#
# Neden Blender: Codex'in yün fotoğrafı (assets/flag/bunting.webp) ve kodla üretilen bez
# ayağı ya ekose ızgara ya da kâğıt gibi okunuyordu (Kerem 2026-11-29: "dokusu falan
# blenderden ultra realistik"). Burada gerçek iplikler kabartı olarak modellenir:
# çözgü ve atkı sırayla birbirinin üstüne çıkar (bez ayağı), her iplik kendi kalınlığında
# ve tonunda, üstte elyaf tüyü. Işık sol üstten, kumaşın kendi ışığıyla aynı yönde.
#
# Dikişsiz: yükseklik alanı tam periyotlu üretilir (numpy), düzlem 3×3 kopya döşenir ve
# kamera ortadaki kopyaya bakar; süzgeç kenarda komşu kopyayı örnekler.
#
# Çıktı: assets/flag/weave.webp (gri, ortalaması 128).

import math
import os
import tempfile

import bpy
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'flag', 'weave.webp')
TILE = 512          # çıktı pikseli
THREADS = 32        # karo başına iplik (iki yönde); HEIGHT_RES'i tam bölmeli (dikiş)
HEIGHT_RES = 1024   # yükseklik alanı çözünürlüğü
SEED = 7


def periodic_noise(n, octaves, rng, falloff=0.6):
    """Tam periyotlu değer gürültüsü: FFT'de düşük frekanslı rastgele faz."""
    out = np.zeros((n, n), np.float32)
    amp = 1.0
    for o in range(octaves):
        f = 2 ** (o + 2)
        spec = np.zeros((n, n), np.complex64)
        for _ in range(f * 2):
            kx, ky = rng.integers(-f, f + 1, 2)
            spec[ky % n, kx % n] += complex(rng.normal(), rng.normal())
        out += amp * np.real(np.fft.ifft2(spec)).astype(np.float32)
        amp *= falloff
    out -= out.mean()
    return out / (np.abs(out).max() + 1e-6)


def weave_height(rng):
    n = HEIGHT_RES
    p = n / THREADS
    y, x = np.mgrid[0:n, 0:n].astype(np.float32)
    i = np.floor(x / p).astype(int) % THREADS
    j = np.floor(y / p).astype(int) % THREADS
    fx = (x % p) / p
    fy = (y % p) / p
    warp_w = 0.86 + 0.16 * rng.random(THREADS)       # çözgü kalınlığı (yün kabarık: aralık az)
    weft_w = 0.86 + 0.16 * rng.random(THREADS)
    warp_t = rng.normal(0, 0.05, THREADS)            # iplik tonu (yükseklikte küçük fark)
    weft_t = rng.normal(0, 0.05, THREADS)
    # İplik kesiti: yuvarlak profil, kalınlık dışında sıfır.
    across_warp = np.clip(1 - ((fx - 0.5) / (0.5 * warp_w[i])) ** 2, 0, 1) ** 0.5
    across_weft = np.clip(1 - ((fy - 0.5) / (0.5 * weft_w[j])) ** 2, 0, 1) ** 0.5
    # Bez ayağı: (i+j) çiftse çözgü üstte, iplik boyunca kemer (üstte tepe, uçta dalış).
    over = ((i + j) % 2 == 0)
    arch_warp = np.sin(np.pi * fy) * 0.35
    arch_weft = np.sin(np.pi * fx) * 0.35
    warp_h = across_warp * (0.65 + np.where(over, arch_warp, -arch_warp)) + warp_t[i]
    weft_h = across_weft * (0.65 + np.where(over, -arch_weft, arch_weft)) + weft_t[j]
    h = np.maximum(warp_h, weft_h)
    # Yün: elyaf tüyü (ince) ve iplik düğümü (orta ölçek), ikisi de periyotlu.
    fuzz = periodic_noise(n, 6, rng, 0.75)
    slub = periodic_noise(n, 3, rng, 0.5)
    h = h + 0.06 * fuzz + 0.09 * slub
    h -= h.min()
    return (h / h.max()).astype(np.float32)


def save_float_image(name, data):
    n = data.shape[0]
    img = bpy.data.images.new(name, n, n, alpha=False, float_buffer=True)
    rgba = np.dstack([data, data, data, np.ones_like(data)]).astype(np.float32)
    img.pixels.foreach_set(np.flipud(rgba).ravel())
    # Bellekteki üretilmiş resmi Cycles başsız koşuda görmüyor (kabartı hiç çıkmıyordu):
    # diske yazılıp yeniden okunur.
    path = os.path.join(tempfile.gettempdir(), f'hexwar-{name}.exr')
    img.filepath_raw = path
    img.file_format = 'OPEN_EXR'
    img.save()
    bpy.data.images.remove(img)
    img = bpy.data.images.load(path, check_existing=False)
    img.colorspace_settings.name = 'Non-Color'
    return img


def build(height):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.preferences.addon_enable(module='cycles')
    scene = bpy.context.scene
    img = save_float_image('yukseklik', height)

    bpy.ops.mesh.primitive_plane_add(size=3.0)
    plane = bpy.context.object
    mat = bpy.data.materials.new('yun')
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    coord = nt.nodes.new('ShaderNodeTexCoord')
    mapping = nt.nodes.new('ShaderNodeMapping')
    # Düzlem 3 birim, karo 1 birim: nesne koordinatında 3 kopya.
    mapping.inputs['Scale'].default_value = (1.0, 1.0, 1.0)
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    tex.interpolation = 'Linear'
    tex.extension = 'REPEAT'
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 1.0
    bump.inputs['Distance'].default_value = 0.02
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Base Color'].default_value = (0.8, 0.8, 0.8, 1)
    bsdf.inputs['Roughness'].default_value = 0.9
    for name, value in (('Sheen Weight', 0.6), ('Sheen Roughness', 0.4), ('Specular IOR Level', 0.15)):
        if name in bsdf.inputs:
            bsdf.inputs[name].default_value = value
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(coord.outputs['Object'], mapping.inputs['Vector'])
    nt.links.new(mapping.outputs['Vector'], tex.inputs['Vector'])
    nt.links.new(tex.outputs['Color'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    nt.links.new(bsdf.outputs[0], out.inputs['Surface'])
    plane.data.materials.append(mat)

    cam_data = bpy.data.cameras.new('kamera')
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = 1.0
    cam = bpy.data.objects.new('kamera', cam_data)
    scene.collection.objects.link(cam)
    # Ortadaki kopya: nesne koordinatı 0..1 aralığı (düzlem −1.5..1.5).
    cam.location = (0.5, 0.5, 5.0)
    scene.camera = cam

    sun_data = bpy.data.lights.new('gunes', 'SUN')
    sun_data.energy = 3.0
    sun_data.angle = math.radians(12.0)
    sun = bpy.data.objects.new('gunes', sun_data)
    scene.collection.objects.link(sun)
    # Sol üstten sıyırarak: iplik kabartısı okunur ama gölge kömür olmaz.
    sun.rotation_euler = (math.radians(58), 0.0, math.radians(-135))
    world = bpy.data.worlds.new('ortam')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.35, 0.35, 0.36, 1)
    scene.world = world

    r = scene.render
    r.engine = 'CYCLES'
    r.resolution_x = r.resolution_y = TILE
    r.resolution_percentage = 100
    r.image_settings.file_format = 'OPEN_EXR'
    r.image_settings.color_depth = '32'
    scene.view_settings.view_transform = 'Raw'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 96
    scene.cycles.use_denoising = True
    scene.cycles.seed = 3
    return scene


def main():
    rng = np.random.default_rng(SEED)
    height = weave_height(rng)
    scene = build(height)
    tmp = os.path.join(tempfile.gettempdir(), 'hexwar-weave.exr')
    scene.render.filepath = tmp
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(tmp, check_existing=False)
    img.colorspace_settings.name = 'Non-Color'
    buf = np.empty(TILE * TILE * 4, np.float32)
    img.pixels.foreach_get(buf)
    lum = np.flipud(buf.reshape(TILE, TILE, 4))[..., 0]
    # Algısal uzaya çek, ortalamayı 128'e oturt: overlay altında renk kaymasın.
    g = np.power(np.clip(lum / lum.mean(), 0, 4), 1 / 2.2)
    g = 128 + (g - g.mean()) / (g.std() + 1e-6) * 34
    out = np.clip(g, 0, 255).astype(np.uint8)
    png = os.path.join(tempfile.gettempdir(), 'hexwar-weave.png')
    pimg = bpy.data.images.new('cikti', TILE, TILE, alpha=False)
    rgba = np.dstack([out, out, out, np.full_like(out, 255)]).astype(np.float32) / 255
    pimg.pixels.foreach_set(np.flipud(rgba).ravel())
    pimg.filepath_raw = png
    pimg.file_format = 'PNG'
    pimg.save()
    # Oyun dosyası webp: PIL yok, Blender kaydeder.
    pimg.filepath_raw = OUT
    pimg.file_format = 'WEBP'
    scene.render.image_settings.quality = 90
    pimg.save()
    print('[flag-weave] png:', png, 'ortalama', float(out.mean()), 'std', float(out.std()), flush=True)


main()
