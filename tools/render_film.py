"""Renders the short looping film shown on the cinema screen: a fishing boat heading out at dusk.

    python tools/render_film.py out_dir --frames 84 [--only 1]
"""
import argparse
import math
import os

import bpy
from mathutils import Vector

ap = argparse.ArgumentParser()
ap.add_argument("out")
ap.add_argument("--frames", type=int, default=84)
ap.add_argument("--only", type=int)
ap.add_argument("--poster", help="write one upright still here instead")
ap.add_argument("--samples", type=int, default=14)
a = ap.parse_args()

FPS = 12  # smoothed to 24 when encoded

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = "CYCLES"
sc.cycles.samples, sc.cycles.use_denoising, sc.cycles.max_bounces = a.samples, True, 4
sc.render.resolution_x, sc.render.resolution_y = 1024, 428
sc.view_settings.view_transform = "AgX"
sc.view_settings.look = "AgX - Medium High Contrast"
sc.view_settings.exposure = -0.2


def mat(name, rgb, rough, metal=0.0, glow=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n = m.node_tree.nodes["Principled BSDF"]
    n.inputs["Base Color"].default_value = (*rgb, 1)
    n.inputs["Roughness"].default_value, n.inputs["Metallic"].default_value = rough, metal
    n.inputs["Emission Color"].default_value = (*rgb, 1)
    n.inputs["Emission Strength"].default_value = glow
    return m


# Dusk sky: a painted gradient with a low sun, so the look doesn't depend on Blender's sky version.
w = sc.world = bpy.data.worlds.new("sky")
w.use_nodes = True
nt = w.node_tree
bg = nt.nodes["Background"]
N = nt.nodes.new
geo, sep, ramp = N("ShaderNodeTexCoord"), N("ShaderNodeSeparateXYZ"), N("ShaderNodeValToRGB")
nt.links.new(geo.outputs["Generated"], sep.inputs[0])
noise, mapn = N("ShaderNodeTexNoise"), N("ShaderNodeMapping")
mapn.inputs["Scale"].default_value = (1.4, 1.4, 11)
noise.inputs["Scale"].default_value, noise.inputs["Detail"].default_value = 2.6, 9
nt.links.new(geo.outputs["Generated"], mapn.inputs[0])
nt.links.new(mapn.outputs[0], noise.inputs["Vector"])
nt.links.new(sep.outputs["Z"], ramp.inputs[0])
el = ramp.color_ramp.elements
el[0].position, el[0].color = 0.0, (1.0, 0.36, 0.12, 1)
el[1].position, el[1].color = 0.55, (0.035, 0.075, 0.17, 1)
for p, c in ((0.05, (0.95, 0.42, 0.2, 1)), (0.13, (0.52, 0.32, 0.3, 1)), (0.26, (0.14, 0.18, 0.29, 1))):
    e = el.new(p)
    e.color = c
clouds, mix = N("ShaderNodeValToRGB"), N("ShaderNodeMix")
clouds.color_ramp.elements[0].position, clouds.color_ramp.elements[1].position = 0.5, 0.74
mix.data_type = "RGBA"
nt.links.new(noise.outputs[0], clouds.inputs[0])
nt.links.new(clouds.outputs[0], mix.inputs["Factor"])
nt.links.new(ramp.outputs[0], mix.inputs["A"])
mix.inputs["B"].default_value = (0.75, 0.3, 0.2, 1)
nt.links.new(mix.outputs["Result"], bg.inputs[0])
bg.inputs[1].default_value = 0.9

sun_dir = Vector((0.2, 1, 0.062)).normalized()
bpy.ops.mesh.primitive_uv_sphere_add(radius=15, location=sun_dir * 1500, segments=48, ring_count=24)
bpy.context.object.data.materials.append(mat("sun", (1, 0.55, 0.22), 1, glow=26))
ld = bpy.data.lights.new("sun", "SUN")
ld.energy, ld.angle, ld.color = 2.2, 0.03, (1, 0.5, 0.24)
so = bpy.data.objects.new("sun", ld)
so.rotation_euler = (-sun_dir).to_track_quat("-Z", "Y").to_euler()
sc.collection.objects.link(so)

# Sea
bpy.ops.mesh.primitive_plane_add(size=2)
sea = bpy.context.object
sea.data.materials.append(mat("sea", (0.006, 0.022, 0.03), 0.06))
o = sea.modifiers.new("ocean", "OCEAN")
o.geometry_mode, o.repeat_x, o.repeat_y = "GENERATE", 5, 9
o.resolution, o.spatial_size, o.size = 11, 60, 1.0
o.wave_scale, o.choppiness, o.wind_velocity, o.wave_scale_min = 1.15, 1.1, 9, 0.02
o.random_seed = 4
sea.location = (-150, -12, 0)
bpy.context.view_layer.update()
xs = [(sea.matrix_world @ Vector(c)) for c in sea.bound_box]
sea.location.x -= (min(p.x for p in xs) + max(p.x for p in xs)) / 2
sea.location.y -= min(p.y for p in xs) + 25
for p in sea.data.polygons:
    p.use_smooth = True
o.time = 1.0
o.keyframe_insert("time", frame=1)
o.time = 1.0 + a.frames / FPS * 0.9
o.keyframe_insert("time", frame=a.frames)
bpy.ops.mesh.primitive_plane_add(size=6000, location=(0, 3400, -0.4))
bpy.context.object.data.materials.append(sea.data.materials[0])

# Boat: a plank-built coastal fishing boat with a raised prow.
hull = mat("hull", (0.05, 0.07, 0.075), 0.55)
trim = mat("trim", (0.35, 0.12, 0.05), 0.6)
boat = bpy.data.objects.new("boat", None)
sc.collection.objects.link(boat)
L, B, n, k = 9.5, 1.25, 28, 9
verts, faces = [], []
for i in range(n + 1):
    t = i / n * 2 - 1
    beam = B * max(0.0, 1 - abs(t) ** 2.6) ** 0.75 + 0.02
    sheer = 0.85 + 1.25 * max(t, 0) ** 2.6 + 0.45 * max(-t, 0) ** 3
    keel = -0.45 + 0.9 * abs(t) ** 5
    for j in range(k):
        s = j / (k - 1) * 2 - 1
        verts.append((t * L / 2, beam * math.copysign(abs(s) ** 0.6, s), keel + (sheer - keel) * abs(s) ** 1.9))
for i in range(n):
    for j in range(k - 1):
        q = i * k + j
        faces.append((q, q + 1, q + k + 1, q + k))
me = bpy.data.meshes.new("hull")
me.from_pydata(verts, [], faces)
h = bpy.data.objects.new("hull", me)
me.materials.append(hull)
h.modifiers.new("s", "SOLIDIFY").thickness = 0.08
h.parent = boat
sc.collection.objects.link(h)


def rod(p, q, r, m):
    p, q = Vector(p), Vector(q)
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=(q - p).length, location=(p + q) / 2, vertices=12)
    c = bpy.context.object
    c.rotation_euler = (q - p).to_track_quat("Z", "Y").to_euler()
    c.data.materials.append(m)
    c.parent = boat
    return c


def block(c, s, m):
    bpy.ops.mesh.primitive_cube_add(size=1, location=c)
    b = bpy.context.object
    b.scale = s
    b.data.materials.append(m)
    b.modifiers.new("b", "BEVEL").width = 0.04
    b.parent = boat


block((-2.3, 0, 1.35), (2.0, 1.5, 1.3), hull)
block((-2.3, 0, 2.06), (2.5, 1.85, 0.1), trim)
block((-1.28, 0, 1.55), (0.04, 1.1, 0.45), mat("window", (1, 0.62, 0.25), 1, glow=6))
rod((0.4, 0, 0.2), (0.4, 0, 5.0), 0.05, hull)
rod((0.4, 0, 1.5), (3.4, 0, 3.9), 0.035, hull)
rod((0.4, 0, 4.9), (4.6, 0, 2.1), 0.012, hull)
rod((0.4, 0, 4.9), (-3.4, 0, 2.1), 0.012, hull)
rod((0.4, 0, 4.9), (3.4, 0, 3.9), 0.012, hull)
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.09, location=(0.4, 0, 5.05))
bpy.context.object.data.materials.append(mat("lantern", (1, 0.75, 0.4), 1, glow=60))
bpy.context.object.parent = boat
for f in range(1, a.frames + 1, 3):
    t = f / FPS
    boat.location = (-5.2 + t * 0.7, 40, 0.12 + 0.16 * math.sin(t * 1.5))
    boat.rotation_euler = (0.035 * math.sin(t * 1.2 + 1), 0.04 * math.sin(t * 1.5 + 0.8), 0.2)
    boat.keyframe_insert("location", frame=f)
    boat.keyframe_insert("rotation_euler", frame=f)

# Far headland with a lighthouse.
rock = mat("rock", (0.03, 0.032, 0.045), 1)
me = bpy.data.meshes.new("land")
vs, fs = [], []
import random
random.seed(3)
for i in range(161):
    x = i / 160
    y = 26 * math.exp(-((x - 0.2) / 0.16) ** 2) + 15 * math.exp(-((x - 0.5) / 0.14) ** 2) + 6 * math.exp(-((x - 0.78) / 0.1) ** 2)
    y += random.uniform(-0.5, 0.5) + 1.2 * math.sin(x * 60) * (y > 2)
    vs += [(-330 + 250 * x, 620, -2), (-330 + 250 * x, 620, max(0, y - 1))]
    if i:
        fs.append((2 * i - 2, 2 * i, 2 * i + 1, 2 * i - 1))
me.from_pydata(vs, [], fs)
me.materials.append(rock)
sc.collection.objects.link(bpy.data.objects.new("land", me))
bpy.ops.mesh.primitive_cone_add(radius1=2.0, radius2=1.3, depth=15, location=(-206, 618, 20))
bpy.context.object.data.materials.append(rock)
bpy.ops.mesh.primitive_uv_sphere_add(radius=1.1, location=(-206, 616, 29))
bpy.context.object.data.materials.append(mat("beam", (1, 0.85, 0.55), 1, glow=40))

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
sc.collection.objects.link(cam)
sc.camera = cam
cam.location = (0, 0, 2.5)
cam.rotation_euler = (math.radians(91.6), 0, math.radians(-1.5))
cam.data.lens, cam.data.clip_end = 44, 8000

if a.poster:
    cam.location, cam.data.sensor_fit, cam.data.lens = (-2.2, 14, 2.3), "HORIZONTAL", 44
    cam.rotation_euler = (math.radians(98), 0, math.radians(1.5))
    sc.render.resolution_x, sc.render.resolution_y, sc.cycles.samples = 640, 960, 96
    sc.render.image_settings.file_format = "WEBP"
    sc.render.image_settings.quality = 88
    sc.frame_set(40)
    sc.render.filepath = os.path.abspath(a.poster)
    bpy.ops.render.render(write_still=True)
    raise SystemExit

os.makedirs(a.out, exist_ok=True)
for f in [a.only] if a.only else range(1, a.frames + 1):
    sc.frame_set(f)
    sc.render.filepath = os.path.join(os.path.abspath(a.out), f"{f:04d}.png")
    bpy.ops.render.render(write_still=True)
