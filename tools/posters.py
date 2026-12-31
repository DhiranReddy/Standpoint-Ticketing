"""Renders the poster photo and the wide on-screen still for each fictional film.

    python tools/posters.py web/public/films [--only carrom] [--samples 96]
"""
import argparse
import math
import os
import random

import bpy
from mathutils import Vector

ap = argparse.ArgumentParser()
ap.add_argument("out")
ap.add_argument("--only")
ap.add_argument("--samples", type=int, default=96)
a = ap.parse_args()
os.makedirs(a.out, exist_ok=True)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.samples, s.cycles.use_denoising, s.cycles.max_bounces = a.samples, True, 8
    s.view_settings.view_transform = "AgX"
    s.view_settings.look = "AgX - Medium High Contrast"
    s.world = bpy.data.worlds.new("w")
    s.world.use_nodes = True
    return s


def world(rgb, k):
    n = bpy.context.scene.world.node_tree.nodes["Background"]
    n.inputs[0].default_value, n.inputs[1].default_value = (*rgb, 1), k


def mat(name, rgb, rough=0.5, metal=0.0, glow=0.0, noise=None, through=0.0):
    """`noise` = (scale, second colour, stretch) mottles the base colour."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    b = t.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value, b.inputs["Metallic"].default_value = rough, metal
    if through:
        b.inputs["Transmission Weight"].default_value = through
    if glow:
        b.inputs["Emission Color"].default_value = (*rgb, 1)
        b.inputs["Emission Strength"].default_value = glow
    if noise:
        scale, other, stretch = noise
        g, mp, n, r = (t.nodes.new(k) for k in ("ShaderNodeTexCoord", "ShaderNodeMapping", "ShaderNodeTexNoise", "ShaderNodeValToRGB"))
        mp.inputs["Scale"].default_value = stretch
        n.inputs["Scale"].default_value, n.inputs["Detail"].default_value = scale, 8
        r.color_ramp.elements[0].position, r.color_ramp.elements[1].position = 0.35, 0.68
        r.color_ramp.elements[0].color, r.color_ramp.elements[1].color = (*rgb, 1), (*other, 1)
        t.links.new(g.outputs["Object"], mp.inputs[0])
        t.links.new(mp.outputs[0], n.inputs["Vector"])
        t.links.new(n.outputs[0], r.inputs[0])
        t.links.new(r.outputs[0], b.inputs["Base Color"])
    return m


def mesh(name, v, f, m, smooth=False):
    me = bpy.data.meshes.new(name)
    me.from_pydata(v, [], f)
    me.materials.append(m)
    me.polygons.foreach_set("use_smooth", [smooth] * len(f))
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    return o


def lathe(profile, m, at=(0, 0, 0), n=96):
    v, f, k = [], [], len(profile)
    for i in range(n):
        t = i / n * 2 * math.pi
        v += [(r * math.cos(t), r * math.sin(t), z) for r, z in profile]
        f += [(i * k + j, (i + 1) % n * k + j, (i + 1) % n * k + j + 1, i * k + j + 1) for j in range(k - 1)]
    o = mesh("lathe", v, f, m, True)
    o.location = at
    b = o.modifiers.new("s", "SUBSURF")
    b.levels = b.render_levels = 1
    return o


def box(c, s, m, bevel=0.01, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=c, rotation=rot)
    o = bpy.context.object
    o.scale = s
    bpy.ops.object.transform_apply(location=False, rotation=False)
    o.data.materials.append(m)
    b = o.modifiers.new("b", "BEVEL")
    b.width, b.segments = bevel, 3
    return o


def rod(p, q, r, m):
    p, q = Vector(p), Vector(q)
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=(q - p).length, location=(p + q) / 2, vertices=16)
    o = bpy.context.object
    o.rotation_euler = (q - p).to_track_quat("Z", "Y").to_euler()
    o.data.materials.append(m)
    return o


def area(at, to, size, energy, rgb=(1, 1, 1), shine=True):
    l = bpy.data.lights.new("a", "AREA")
    l.size, l.energy, l.color = size, energy, rgb
    o = bpy.data.objects.new("a", l)
    o.visible_glossy = shine
    o.location = at
    o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.collection.objects.link(o)


def shoot(name, tall, wide):
    s = bpy.context.scene
    for kind, (at, to, lens, w, h) in (("poster", (*tall, 640, 960)), ("still", (*wide, 1024, 428))):
        c = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
        bpy.context.collection.objects.link(c)
        c.location = at
        d = Vector(to) - Vector(at)
        c.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        c.data.sensor_fit, c.data.lens = "HORIZONTAL", lens
        s.camera = c
        s.render.resolution_x, s.render.resolution_y = w, h
        s.render.image_settings.file_format = "WEBP"
        s.render.image_settings.quality = 88
        s.render.filepath = os.path.join(os.path.abspath(a.out), f"{name}-{kind}.webp")
        bpy.ops.render.render(write_still=True)


def filter_coffee():
    """A steel tumbler and davara on a red oxide floor in morning light."""
    reset()
    world((1, 0.86, 0.7), 0.25)
    floor = mat("oxide", (0.105, 0.011, 0.008), 0.2, noise=(5, (0.17, 0.022, 0.014), (1, 1, 1)))
    box((0, 0, -0.05), (30, 30, 0.1), floor)
    steel = mat("steel", (0.72, 0.7, 0.67), 0.13, 1)
    lathe([(0, 0.02), (0.72, 0.02), (0.8, 0.05), (0.86, 0.2), (0.92, 0.52), (1.02, 0.56), (1.04, 0.585), (1.0, 0.6), (0.9, 0.57), (0.83, 0.2), (0.76, 0.09), (0, 0.08)], steel)
    lathe([(0, 0.1), (0.4, 0.1), (0.44, 0.13), (0.47, 0.5), (0.53, 1.18), (0.61, 1.22), (0.62, 1.25), (0.59, 1.265), (0.51, 1.2), (0.45, 0.5), (0.42, 0.18), (0, 0.17)], steel)
    lathe([(0, 1.07), (0.3, 1.075), (0.46, 1.07), (0.503, 1.09)], mat("coffee", (0.17, 0.062, 0.022), 0.25))
    foam = mat("foam", (0.62, 0.38, 0.2), 0.5)
    random.seed(8)
    for i in range(420):
        r, t = 0.49 * math.sqrt(random.random()), random.random() * 6.283
        if r < 0.3 and random.random() < 0.75:
            continue
        q = random.uniform(0.008, 0.032)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=q, location=(r * math.cos(t), r * math.sin(t), 1.075), segments=12, ring_count=8)
        bpy.context.object.data.materials.append(foam)
        bpy.ops.object.shade_smooth()
    bean = mat("bean", (0.06, 0.022, 0.01), 0.35)
    for i in range(26):
        t, r = random.uniform(-0.6, 2.2), random.uniform(1.35, 2.9)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.075, location=(r * math.cos(t), r * math.sin(t), 0.05), segments=20, ring_count=12)
        o = bpy.context.object
        o.scale, o.rotation_euler = (1.35, 0.95, 0.68), (random.uniform(-0.3, 0.3), 0, random.random() * 6)
        o.data.materials.append(bean)
        bpy.ops.object.shade_smooth()
    # Sun through a window grille.
    l = bpy.data.lights.new("sun", "SUN")
    l.energy, l.angle, l.color = 6.5, 0.012, (1, 0.72, 0.42)
    o = bpy.data.objects.new("sun", l)
    o.rotation_euler = Vector((-0.75, -0.55, -0.62)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.collection.objects.link(o)
    dark = mat("grille", (0.05, 0.03, 0.02), 0.8)
    for i in range(-9, 10):
        c = Vector((7.5, 5.5, 6.2)) + Vector((-0.59, 0.8, 0)) * i * 0.85
        rod(c + Vector((0, 0, -5)), c + Vector((0, 0, 5)), 0.17, dark)
    area((-3, -2, 5), (0, 0, 0.5), 4, 90, (1, 0.85, 0.7))
    shoot("filter-coffee", ((0.5, -3.6, 4.3), (0.12, 0.42, 0.42), 50), ((1.5, -5.2, 2.3), (0.7, 0.1, 0.62), 44))


def carrom():
    """A carrom board mid-game under one hanging lamp."""
    reset()
    world((0.4, 0.5, 0.7), 0.03)
    ply = mat("ply", (0.58, 0.36, 0.17), 0.2, noise=(2.2, (0.7, 0.47, 0.25), (1, 9, 1)))
    frame = mat("frame", (0.055, 0.018, 0.009), 0.28, noise=(3, (0.11, 0.04, 0.02), (8, 1, 1)))
    line = mat("line", (0.02, 0.012, 0.01), 0.5)
    red = mat("red", (0.42, 0.02, 0.018), 0.4)
    box((0, 0, -0.05), (7.4, 7.4, 0.1), ply, 0.001)
    for s in (-1, 1):
        box((s * 3.95, 0, 0.1), (0.6, 8.5, 0.5), frame, 0.05)
        box((0, s * 3.95, 0.1), (8.5, 0.6, 0.5), frame, 0.05)
    box((0, 0, -1.6), (30, 30, 0.1), mat("cloth", (0.02, 0.035, 0.04), 0.95))

    def ring(at, r, w, m, z=0.003):
        n = 96
        v = [((r + s * w / 2) * math.cos(i / n * 6.28319) + at[0], (r + s * w / 2) * math.sin(i / n * 6.28319) + at[1], z) for i in range(n) for s in (-1, 1)]
        mesh("ring", v, [(2 * i, 2 * i + 1, 2 * ((i + 1) % n) + 1, 2 * ((i + 1) % n)) for i in range(n)], m)

    def disc(at, r, m, z=0.004):
        bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=0.002, location=(*at, z), vertices=64)
        bpy.context.object.data.materials.append(m)

    ring((0, 0), 0.86, 0.025, line)
    ring((0, 0), 0.27, 0.03, red)
    for k in range(4):
        c, s = [(1, 0), (0, 1), (-1, 0), (0, -1)][k]
        R = lambda x, y: (c * x - s * y, s * x + c * y)
        for y, w in ((-2.62, 0.03), (-2.28, 0.012)):
            p, q = R(-2.3, y), R(2.3, y)
            rod((*p, -w * 0.7), (*q, -w * 0.7), w, line)
        for x in (-2.3, 2.3):
            disc(R(x, -2.45), 0.165, red)
            ring(R(x, -2.45), 0.17, 0.02, line, 0.006)
        disc(R(-3.36, -3.36), 0.27, line)
        p, q = R(-2.7, -2.7), R(-1.35, -1.35)
        rod((*p, -0.01), (*q, -0.01), 0.018, line)
    pale, ebony, queen = mat("pale", (0.72, 0.52, 0.3), 0.3), mat("ebony", (0.018, 0.015, 0.014), 0.3), mat("queen", (0.55, 0.015, 0.02), 0.25)
    coin = [(0, 0.1), (0.1, 0.1), (0.115, 0.09), (0.15, 0.09), (0.165, 0.1), (0.205, 0.1), (0.222, 0.085), (0.222, 0.02), (0.205, 0.005), (0, 0.005)]
    random.seed(12)
    put = [(0.05, 0.02)]
    lathe(coin, queen, (*put[0], 0))
    tries = 0
    while len(put) < 16 and tries < 4000:
        tries += 1
        r = random.uniform(0.45, 2.0) if len(put) < 12 else random.uniform(2, 3)
        t = random.random() * 6.283
        p = (r * math.cos(t), r * math.sin(t))
        if abs(p[0]) > 3.3 or abs(p[1]) > 3.3 or (abs(p[0]) < 0.6 and p[1] < -1.2) or any(math.dist(p, q) < 0.47 for q in put):
            continue
        put.append(p)
        lathe(coin, pale if len(put) % 2 else ebony, (*p, 0))
    lathe([(0, 0.12), (0.17, 0.12), (0.19, 0.105), (0.25, 0.105), (0.27, 0.12), (0.31, 0.12), (0.335, 0.1), (0.335, 0.02), (0.31, 0.005), (0, 0.005)], mat("striker", (0.8, 0.72, 0.5), 0.12), (0.12, -2.45, 0))
    area((0.6, 0.9, 5.5), (0, -0.2, 0), 1.0, 430, (1, 0.72, 0.42))
    area((-7, 3, 4), (0, 0, 0), 3, 60, (0.4, 0.6, 1))
    shoot("carrom", ((0.5, -5.6, 4.6), (0.05, 0.25, 0.0), 46), ((1.9, -5.4, 1.9), (-0.1, -0.2, 0.0), 40))


def umbrella(at, r, m, steel, n=8, spin=0.0):
    v, f = [], []
    rings, per = 9, 8
    N = n * per
    for i in range(rings + 1):
        t = i / rings
        for j in range(N):
            g = j / N * 2 * math.pi + spin
            sag = abs(math.sin((j % per) / per * math.pi))
            rr = r * math.sin(t * 1.25) / math.sin(1.25) * (1 - 0.075 * sag * t ** 2)
            v.append((rr * math.cos(g), rr * math.sin(g), 0.55 * r * (math.cos(t * 1.25) - 1) - 0.05 * r * sag * t))
    for i in range(rings):
        f += [(i * N + j, i * N + (j + 1) % N, (i + 1) * N + (j + 1) % N, (i + 1) * N + j) for j in range(N)]
    o = mesh("umb", v, f, m, True)
    o.location = at
    o.rotation_euler = (random.uniform(-0.16, 0.16), random.uniform(-0.16, 0.16), 0)
    o.modifiers.new("s", "SOLIDIFY").thickness = 0.008
    for j in range(n):
        g = j / n * 2 * math.pi + spin
        pts = [(r * math.sin(t * 1.25) / math.sin(1.25) * math.cos(g), r * math.sin(t * 1.25) / math.sin(1.25) * math.sin(g), 0.55 * r * (math.cos(t * 1.25) - 1) + 0.006) for t in (0, 0.34, 0.68, 1.0)]
        for p, q in zip(pts, pts[1:]):
            c = rod(p, q, 0.007, steel)
            c.parent = o
    c = rod((0, 0, -0.02), (0, 0, 0.13), 0.02, steel)
    c.parent = o


def kode():
    """A street of black umbrellas from above, and one yellow one."""
    reset()
    world((0.5, 0.62, 0.75), 0.55)
    wet = mat("wet", (0.018, 0.02, 0.024), 0.09, noise=(0.9, (0.045, 0.046, 0.05), (1, 1, 1)))
    box((0, 0, -1.75), (40, 40, 0.1), wet)
    stone = mat("kerb", (0.17, 0.16, 0.15), 0.35)
    for i in range(-14, 15):
        box((-3.6, i * 1.22, -1.62), (0.4, 1.18, 0.2), stone, 0.03)
    black, steel = mat("nylon", (0.012, 0.013, 0.016), 0.32), mat("rib", (0.35, 0.35, 0.36), 0.25, 1)
    yellow = mat("yellow", (0.95, 0.5, 0.012), 0.35)
    random.seed(21)
    put = [(0.35, -0.25)]
    umbrella((*put[0], 0.12), 0.88, yellow, steel, spin=0.3)
    tries = 0
    while len(put) < 46 and tries < 9000:
        tries += 1
        p = (random.uniform(-7.5, 7.5), random.uniform(-6.5, 6.5))
        if any(math.dist(p, q) < 1.62 for q in put):
            continue
        put.append(p)
        umbrella((*p, random.uniform(-0.18, 0.1)), random.uniform(0.76, 0.92), black, steel, spin=random.random() * 6)
    area((4, 5, 9), (0, 0, 0), 5, 900, (0.75, 0.85, 1), False)
    area((-9, -4, 3), (0, 0, -1), 1.5, 700, (1, 0.6, 0.25))
    # Rain, caught as short streaks falling towards the street.
    rain = mat("rain", (0.8, 0.88, 1), 0.2, glow=0.35)
    v, f = [], []
    for i in range(900):
        x, y, z = random.uniform(-7, 7), random.uniform(-7, 7), random.uniform(0.6, 6)
        w, h = 0.0035, random.uniform(0.15, 0.4)
        k = len(v)
        v += [(x - w, y, z), (x + w, y, z), (x + w, y, z + h), (x - w, y, z + h)]
        f.append((k, k + 1, k + 2, k + 3))
    mesh("rain", v, f, rain)
    shoot("kode", ((0.2, -1.2, 9.2), (0.12, 0.35, 0), 50), ((0.9, -3.4, 7.6), (0.5, 0.05, 0), 38))


def kite_season():
    """Paper kites over a city terrace at noon."""
    sc = reset()
    t = sc.world.node_tree
    bg = t.nodes["Background"]
    N = t.nodes.new
    g, sep, ramp, mp, n, cl, mix = N("ShaderNodeTexCoord"), N("ShaderNodeSeparateXYZ"), N("ShaderNodeValToRGB"), N("ShaderNodeMapping"), N("ShaderNodeTexNoise"), N("ShaderNodeValToRGB"), N("ShaderNodeMix")
    L = t.links.new
    L(g.outputs["Generated"], sep.inputs[0])
    L(sep.outputs["Z"], ramp.inputs[0])
    ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = (0.55, 0.72, 0.85, 1), (0.05, 0.2, 0.5, 1)
    ramp.color_ramp.elements[1].position = 0.8
    mp.inputs["Scale"].default_value = (1.6, 1.6, 3.4)
    n.inputs["Scale"].default_value, n.inputs["Detail"].default_value = 2.1, 11
    L(g.outputs["Generated"], mp.inputs[0])
    L(mp.outputs[0], n.inputs["Vector"])
    L(n.outputs[0], cl.inputs[0])
    cl.color_ramp.elements[0].position, cl.color_ramp.elements[1].position = 0.52, 0.72
    mix.data_type = "RGBA"
    L(cl.outputs[0], mix.inputs["Factor"])
    L(ramp.outputs[0], mix.inputs["A"])
    mix.inputs["B"].default_value = (0.95, 0.95, 0.94, 1)
    L(mix.outputs["Result"], bg.inputs[0])
    bg.inputs[1].default_value = 0.95
    l = bpy.data.lights.new("sun", "SUN")
    l.energy, l.angle, l.color = 4.2, 0.01, (1, 0.93, 0.8)
    o = bpy.data.objects.new("sun", l)
    o.rotation_euler = Vector((0.35, 0.5, -0.8)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.collection.objects.link(o)
    bamboo = mat("bamboo", (0.42, 0.25, 0.1), 0.6)
    thread = mat("thread", (0.9, 0.2, 0.3), 0.6)
    papers = [(0.85, 0.03, 0.12), (0.95, 0.42, 0.01), (0.9, 0.9, 0.86), (0.02, 0.32, 0.17), (0.3, 0.02, 0.32), (0.95, 0.65, 0.02), (0.02, 0.16, 0.5)]

    def paper(rgb):
        m = mat("p", rgb, 0.65)
        b = m.node_tree.nodes["Principled BSDF"]
        # Tissue lets the sun through.
        tr, ad = m.node_tree.nodes.new("ShaderNodeBsdfTranslucent"), m.node_tree.nodes.new("ShaderNodeMixShader")
        tr.inputs[0].default_value = (*rgb, 1)
        ad.inputs[0].default_value = 0.55
        out = m.node_tree.nodes["Material Output"]
        m.node_tree.links.new(b.outputs[0], ad.inputs[1])
        m.node_tree.links.new(tr.outputs[0], ad.inputs[2])
        m.node_tree.links.new(ad.outputs[0], out.inputs[0])
        return m

    def kite(at, size, one, two, roll, yaw):
        root = bpy.data.objects.new("k", None)
        bpy.context.collection.objects.link(root)
        k = 14
        bend = lambda x: -0.16 * (1 - (abs(x) ** 2))
        for half, m in ((1, one), (-1, two)):
            v, f = [], []
            for i in range(k + 1):
                x = i / k * half
                top, low = 1 - abs(x), -(1 - abs(x))
                for j in range(9):
                    v.append((x, bend(x) + 0.02 * math.sin(j * 0.8), low + (top - low) * j / 8))
            for i in range(k):
                f += [(i * 9 + j, (i + 1) * 9 + j, (i + 1) * 9 + j + 1, i * 9 + j + 1) for j in range(8)]
            mesh("paper", v, f, m, True).parent = root
        for i in range(12):
            x0, x1 = -1 + i / 6, -1 + (i + 1) / 6
            rod((x0, bend(x0) + 0.02, 0.22 * (1 - x0 * x0)), (x1, bend(x1) + 0.02, 0.22 * (1 - x1 * x1)), 0.012, bamboo).parent = root
        rod((0, -0.14, -1), (0, -0.14, 1), 0.016, bamboo).parent = root
        mesh("tail", [(-0.16, -0.02, -1.24), (0.16, -0.02, -1.24), (0, -0.02, -0.93)], [(0, 1, 2)], two).parent = root
        root.location, root.scale, root.rotation_euler = at, (size,) * 3, (0.25, roll, yaw)
        p = Vector(at)
        last = p
        for i in range(1, 9):
            s = i / 8
            q = p.lerp(Vector((at[0] * 0.3 + roll * 3, -6, -7)), s) + Vector((0, 0, -1.4 * math.sin(s * math.pi)))
            rod(last, q, 0.006, thread)
            last = q

    random.seed(4)
    P = [paper(c) for c in papers]
    kite((0.15, 6, 1.7), 1.5, P[0], P[1], 0.35, 0.1)
    kite((-2.7, 12, 5.3), 1.3, P[5], P[4], -0.4, -0.2)
    kite((3.2, 13, 4.6), 1.3, P[3], P[2], 0.6, 0.2)
    kite((-3.6, 16, 0.5), 1.3, P[6], P[2], 0.2, 0)
    for i in range(16):
        kite((random.uniform(-17, 17), random.uniform(22, 44), random.uniform(1, 17)), 1.2, random.choice(P), random.choice(P), random.uniform(-0.8, 0.8), random.uniform(-0.4, 0.4))
    # Terraces along the bottom.
    walls = [mat(f"w{i}", c, 0.85) for i, c in enumerate(((0.5, 0.36, 0.22), (0.62, 0.55, 0.45), (0.32, 0.42, 0.44), (0.55, 0.25, 0.18)))]
    dark = mat("dark", (0.02, 0.02, 0.025), 0.6)
    tank = mat("tank", (0.02, 0.02, 0.022), 0.45)
    x = -34
    while x < 34:
        w, h = random.uniform(3, 5.5), random.uniform(2.5, 5.6)
        y = random.uniform(38, 48)
        box((x + w / 2, y, -9 + h / 2), (w, 5, h), random.choice(walls), 0.02)
        box((x + w / 2, y, -24), (w, 5, 30), random.choice(walls), 0.02)
        box((x + w / 2, y - 2.4, -9 + h + 0.25), (w, 0.15, 0.5), random.choice(walls), 0.02)
        for i in range(int(w // 1.3)):
            box((x + 0.9 + i * 1.3, y - 2.5, -9 + h - 1.2), (0.6, 0.06, 0.9), dark, 0.01)
        if random.random() < 0.55:
            bpy.ops.mesh.primitive_cylinder_add(radius=0.55, depth=1.2, location=(x + w * 0.6, y, -9 + h + 0.7))
            bpy.context.object.data.materials.append(tank)
        x += w + random.uniform(0, 0.4)
    shoot("kite-season", ((0, -3, 0), (0.05, 8, 3.3), 32), ((0, -4, 0.2), (0.5, 8, 2.0), 27))


ALL = {"filter-coffee": filter_coffee, "carrom": carrom, "kode": kode, "kite-season": kite_season}
for k, fn in ALL.items():
    if not a.only or a.only == k:
        fn()
        print("done", k, flush=True)
