"""Bakes the light in a hall with Blender so the web app only has to play it back.

    pip install bpy numpy opencv-python
    python tools/bake.py web/venues/cinema.json web/public/venues/cinema [--size 2048] [--samples 96] [--preview out.png]
"""
import argparse
import math
import os
import sys

import numpy as np
import bpy  # noqa: E402  (must come before mathutils)
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hall as H  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("config")
ap.add_argument("out")
ap.add_argument("--size", type=int, default=2048)
ap.add_argument("--samples", type=int, default=96)
ap.add_argument("--preview")
ap.add_argument("--view", default="front")
a = ap.parse_args()

COLOUR = {
    "carpet": (0.06, 0.03, 0.032), "panel_a": (0.16, 0.085, 0.062), "panel_b": (0.10, 0.05, 0.045), "wood": (0.2, 0.095, 0.045),
    "black": (0.018, 0.016, 0.016), "ceiling": (0.11, 0.09, 0.08), "curtain": (0.2, 0.014, 0.02), "metal": (0.12, 0.1, 0.08),
    "lamp": (0.8, 0.8, 0.8), "led": (0.8, 0.8, 0.8), "exit": (0.1, 0.5, 0.2), "booth": (0.05, 0.06, 0.08), "concrete": (0.2, 0.2, 0.2),
}
SEAT = {H.UPHOLSTERY: (0.24, 0.022, 0.03), H.SHELL: (0.02, 0.018, 0.018), H.TIMBER: (0.12, 0.055, 0.03)}

bl = lambda p: (p[0], -p[2], p[1])
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = "CYCLES"
sc.cycles.device = "CPU"
sc.world = bpy.data.worlds.new("w")
sc.world.color = (0, 0, 0)


def material(name, rgb, glow=0.0, rough=0.7):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    n = mat.node_tree.nodes["Principled BSDF"]
    n.inputs["Base Color"].default_value = (*rgb, 1)
    n.inputs["Roughness"].default_value = rough
    if glow:
        n.inputs["Emission Color"].default_value = (*rgb, 1)
        n.inputs["Emission Strength"].default_value = glow
    return mat


hall, rows, seats = H.load(a.config)
W, D, HT = H.dims(hall, rows)
mesh, lamps = H.build(hall, rows)

# --- static hall
me = bpy.data.meshes.new("hall")
me.from_pydata([bl(v) for v in mesh.v], [], mesh.f)
for name in H.MATERIALS:
    me.materials.append(material(name, COLOUR[name], rough=0.45 if name in ("wood", "metal") else 0.9))
me.polygons.foreach_set("material_index", mesh.m)
uv0 = me.uv_layers.new(name="tile")
uv0.data.foreach_set("uv", np.array(mesh.uv, np.float32).ravel())
me.uv_layers.new(name="light")
me.uv_layers.active = me.uv_layers["light"]
ob = bpy.data.objects.new("hall", me)
sc.collection.objects.link(ob)

# --- seats: every copy joined, so each one is lit where it stands
seat_objects = []
for si, s in enumerate(hall["sections"]):
    key = s["seatWidth"]
    if any(o["w"] == key for o in seat_objects):
        next(o for o in seat_objects if o["w"] == key)["sections"].append(si)
    else:
        seat_objects.append(dict(w=key, sections=[si], recliner=key > 0.7))
for so in seat_objects:
    V, F, part, fold = H.seat(so["w"], so["recliner"])
    at = np.array([(x, y, z) for si, x, y, z in seats if si in so["sections"]])
    n = len(at)
    allv = (V[None] + at[:, None]).reshape(-1, 3)
    allf = (F[None] + (np.arange(n) * len(V))[:, None, None]).reshape(-1, 4)
    m2 = bpy.data.meshes.new("seats")
    m2.from_pydata([bl(v) for v in allv], [], allf.tolist())
    for k in sorted(SEAT):
        m2.materials.append(material(f"seat{k}", SEAT[k], rough=0.5))
    m2.polygons.foreach_set("material_index", np.tile(part[F[:, 0]], n).astype(np.int32))
    m2.polygons.foreach_set("use_smooth", np.ones(len(allf), bool))
    m2.update()
    o2 = bpy.data.objects.new("seats", m2)
    sc.collection.objects.link(o2)
    so.update(V=V, F=F, part=part, fold=fold, n=n, ob=o2)
    print("seat", so["w"], len(V), "verts", len(F) * 2, "tris", n)

# --- lights
groups = {"house": [], "film": [], "always": []}
for l in lamps:
    kind = {"spot": "SPOT", "area": "AREA", "point": "POINT"}[l["kind"]]
    ld = bpy.data.lights.new("l", kind)
    ld.energy = l["e"]
    ld.color = l["c"]
    if kind == "SPOT":
        ld.spot_size, ld.spot_blend, ld.shadow_soft_size = math.radians(l["angle"]), 0.9, 0.05
    elif kind == "AREA":
        ld.shape = "RECTANGLE"
        ld.size, ld.size_y = l["size"]
    else:
        ld.shadow_soft_size = 0.1
    lo = bpy.data.objects.new("l", ld)
    lo.location = bl(l["p"])
    if "d" in l:
        lo.rotation_euler = Vector(bl(l["d"])).to_track_quat("-Z", "Y").to_euler()
        if kind == "AREA":
            # Long side runs along the wall it hides behind.
            zaxis = -Vector(bl(l["d"])).normalized()
            along = Vector((1, 0, 0)) if l.get("flip") else Vector((0, 1, 0))
            if l.get("flip"):
                ld.size, ld.size_y = l["size"][1], l["size"][0]
            yaxis = zaxis.cross(along).normalized()
            from mathutils import Matrix
            lo.rotation_euler = Matrix((along, yaxis, zaxis)).transposed().to_euler()
    sc.collection.objects.link(lo)
    groups[l["g"]].append(lo)
s = hall["screen"]
ld = bpy.data.lights.new("screen", "AREA")
ld.shape, ld.size, ld.size_y, ld.energy = "RECTANGLE", s["width"], s["height"], 420 * s["width"] * s["height"] / 82  # the same brightness on every screen
lo = bpy.data.objects.new("screen", ld)
lo.location = bl((0, s["bottom"] + s["height"] / 2, 0.02))
lo.rotation_euler = Vector(bl((0, 0, 1))).to_track_quat("-Z", "Y").to_euler()
sc.collection.objects.link(lo)
groups["film"].append(lo)


def light(*on):
    for g, obs in groups.items():
        for o in obs:
            o.hide_render = g not in on


if a.preview:
    light("house", "always")
    sc.view_settings.view_transform = "AgX"
    for name, k in (("lamp", 14), ("led", 5), ("exit", 5), ("booth", 2)):
        n = bpy.data.materials[name].node_tree.nodes["Principled BSDF"]
        n.inputs["Emission Color"].default_value = {"lamp": (1, .75, .45, 1), "led": (1, .75, .45, 1), "exit": (.05, 1, .35, 1), "booth": (.5, .65, 1, 1)}[name]
        n.inputs["Emission Strength"].default_value = k
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    views = {"front": ((0, 6.4, -5.5), (0, 1.7, 11), 52, 1280, 800), "close": ((-1.2, 2.6, 7.2), (1.2, 1.3, 11), 48, 1280, 800), "seat": ((0.3, 3.27, 14.2), (0, 4.0, 0), 75, 1280, 800)}
    p, t, fov, rw, rh = views[a.view]
    cam.location = bl(p)
    cam.rotation_euler = (Vector(bl(t)) - Vector(bl(p))).to_track_quat("-Z", "Y").to_euler()
    cam.data.angle = math.radians(fov)
    if a.view == "front":
        # Look through the screen wall.
        cam.data.clip_start = 5.8
    if a.view == "seat":
        light("film", "always")
    sc.render.resolution_x, sc.render.resolution_y = rw, rh
    sc.cycles.samples = a.samples
    sc.cycles.use_denoising = True
    sc.render.filepath = os.path.abspath(a.preview)
    bpy.ops.render.render(write_still=True)
    sys.exit()

# --- bake -------------------------------------------------------------------
import json  # noqa: E402
import time  # noqa: E402
import cv2  # noqa: E402

os.makedirs(a.out, exist_ok=True)
t0 = time.time()
say = lambda *x: print(f"[{time.time() - t0:5.0f}s]", *x, flush=True)
sc.cycles.samples = a.samples
sc.cycles.use_denoising = False
sc.cycles.max_bounces = 6
sc.render.bake.use_pass_direct = sc.render.bake.use_pass_indirect = True
sc.render.bake.use_pass_color = False
sc.render.bake.margin = 10


def only(o):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


def encode(rgb, path, quality):
    """Square-root encoding keeps the shadows smooth in 8 bits. Returns the scale to undo it."""
    top = float(np.percentile(rgb, 99.7)) or 1.0
    out = np.sqrt(np.clip(rgb / top, 0, 1)) * 255
    cv2.imwrite(path, cv2.cvtColor(np.round(out).astype(np.uint8), cv2.COLOR_RGB2BGR), [cv2.IMWRITE_WEBP_QUALITY, quality])
    return top


only(ob)
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(40), island_margin=0.0012, area_weight=0, scale_to_bounds=False)
bpy.ops.uv.average_islands_scale()
bpy.ops.uv.pack_islands(margin=0.0012, rotate=True)
bpy.ops.object.mode_set(mode="OBJECT")
uv1 = np.zeros(len(me.loops) * 2, np.float32)
me.uv_layers["light"].data.foreach_get("uv", uv1)
uv1 = uv1.reshape(-1, 2)
q = uv1.reshape(-1, 4, 2)
e1, e2 = q[:, 1] - q[:, 0], q[:, 3] - q[:, 0]
say("unwrapped", len(me.polygons), "faces, fill", round(float(np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]).sum()), 2))

meta = {"range": {}, "seats": []}
img = bpy.data.images.new("light", a.size, a.size, float_buffer=True, alpha=False)
img.colorspace_settings.name = "Non-Color"
for mat in me.materials:
    n = mat.node_tree.nodes.new("ShaderNodeTexImage")
    n.image = img
    mat.node_tree.nodes.active = n

for state, on in (("house", ("house", "always")), ("film", ("film", "always"))):
    light(*on)
    only(ob)
    bpy.ops.object.bake(type="DIFFUSE", target="IMAGE_TEXTURES", use_clear=True)
    px = np.empty(a.size * a.size * 4, np.float32)
    img.pixels.foreach_get(px)
    rgb = px.reshape(a.size, a.size, 4)[::-1, :, :3]
    # Filter in the encoded space so dark and bright noise are treated alike.
    root = np.sqrt(np.maximum(rgb, 0)).astype(np.float32)
    root = cv2.medianBlur(root, 3)
    root = cv2.bilateralFilter(root, 7, 0.12 * float(root.std() + root.mean()), 2.2)
    meta["range"][f"hall-{state}"] = encode(root ** 2, f"{a.out}/hall-{state}.webp", 86)
    say("hall", state)
    for i, so in enumerate(seat_objects):
        m2 = so["ob"].data
        if "light" not in m2.color_attributes:
            m2.color_attributes.new("light", "FLOAT_COLOR", "POINT")
        m2.color_attributes.active_color_index = m2.color_attributes.render_color_index = 0
        only(so["ob"])
        sc.cycles.samples = a.samples * 2
        bpy.ops.object.bake(type="DIFFUSE", target="VERTEX_COLORS", use_clear=True)
        sc.cycles.samples = a.samples
        c = np.empty(len(m2.vertices) * 4, np.float32)
        m2.color_attributes["light"].data.foreach_get("color", c)
        c = c.reshape(so["n"], len(so["V"]), 4)[..., :3].astype(np.float64)
        # Average each vertex with its neighbours on the seat to remove speckle.
        F = so["F"]
        for _ in range(2):
            acc, w = c * 2, np.full(len(so["V"]), 2.0)
            for j in range(4):
                np.add.at(acc.transpose(1, 0, 2), F[:, j], c[:, F[:, (j + 1) % 4]].transpose(1, 0, 2))
                np.add.at(w, F[:, j], 1)
            c = acc / w[None, :, None]
        meta["range"][f"seat{i}-{state}"] = encode(c, f"{a.out}/seat{i}-{state}.webp", 92)
        say("seats", i, state)

# --- geometry, little-endian: positions f32x3, then per-vertex extras, then u16/u32 indices
v = np.array(mesh.v, np.float32)
f = np.array(mesh.f, np.uint32)
mats = np.repeat(np.array(mesh.m, np.uint8), 4)
front = np.repeat(np.array(mesh.front, np.uint8), 4)
order = np.argsort(np.array(mesh.front), kind="stable")
tri = f[order][:, [0, 1, 2, 0, 2, 3]].ravel()
lay = np.stack([uv1[:, 0], 1 - uv1[:, 1]], 1)
with open(f"{a.out}/hall.bin", "wb") as fh:
    for arr in (v, np.array(mesh.uv, np.float32), (np.clip(lay, 0, 1) * 65535).round().astype(np.uint16), np.stack([mats, front, mats * 0, mats * 0], 1), tri):
        fh.write(arr.tobytes())
meta["hall"] = {"vertices": len(v), "indices": len(tri), "frontIndices": int(6 * sum(mesh.front))}
for i, so in enumerate(seat_objects):
    V, F = so["V"], so["F"]
    nrm = np.zeros_like(V)
    n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 3]] - V[F[:, 0]])
    for j in range(4):
        np.add.at(nrm, F[:, j], n)
    nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-9)
    tri = F[:, [0, 1, 2, 0, 2, 3]].ravel().astype(np.uint16)
    with open(f"{a.out}/seat{i}.bin", "wb") as fh:
        for arr in (V.astype(np.float32), nrm.astype(np.float32), np.stack([so["part"], so["fold"], so["part"] * 0, so["part"] * 0], 1).astype(np.uint8), tri):
            fh.write(arr.tobytes())
    meta["seats"].append({"width": so["w"], "vertices": len(V), "indices": len(tri), "count": so["n"], "sections": [hall["sections"][k]["name"] for k in so["sections"]]})
meta["size"] = {"half": W, "depth": D, "height": HT}
json.dump(meta, open(f"{a.out}/bake.json", "w"), indent=1)
say("done")
