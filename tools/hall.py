"""Models a cinema hall and its seats from a venue config. Used by bake.py.

Units are metres. Axes match the web app: x right, y up, z away from the screen.
"""
import json
import numpy as np

MATERIALS = ["carpet", "panel_a", "panel_b", "wood", "black", "ceiling", "curtain", "metal", "lamp", "led", "exit", "booth", "concrete"]
FRONT = {"curtain"}


class Mesh:
    """Quads with a material and a box-mapped texture coordinate in metres."""

    def __init__(self):
        self.v, self.f, self.m, self.uv, self.front = [], [], [], [], []

    def quad(self, a, b, c, d, mat, front=False):
        p = np.array([a, b, c, d], float)
        n = np.cross(p[1] - p[0], p[3] - p[0])
        if np.linalg.norm(n) < 1e-9:
            return
        ax = int(np.argmax(np.abs(n)))
        uv = p[:, [2, 1]] if ax == 0 else p[:, [0, 2]] if ax == 1 else p[:, [0, 1]]
        i = len(self.v)
        self.v += p.tolist()
        self.f.append((i, i + 1, i + 2, i + 3))
        self.m.append(MATERIALS.index(mat))
        self.uv += uv.tolist()
        self.front.append(front)

    def box(self, lo, hi, mat, skip="", front=False, c=0.0):
        """Axis-aligned box. `skip` drops hidden faces (x X y Y z Z = low/high side). `c` chamfers the edges."""
        (x0, y0, z0), (x1, y1, z1) = lo, hi
        if c:
            c = min(c, (x1 - x0) / 2.01, (y1 - y0) / 2.01, (z1 - z0) / 2.01)
        P = lambda i, j, k, ax: (
            (x0, x1)[i] + (0 if ax == 0 else c * (1 - 2 * i)),
            (y0, y1)[j] + (0 if ax == 1 else c * (1 - 2 * j)),
            (z0, z1)[k] + (0 if ax == 2 else c * (1 - 2 * k)),
        )
        faces = {
            "x": (0, [(0, 0, 0), (0, 0, 1), (0, 1, 1), (0, 1, 0)]), "X": (0, [(1, 0, 1), (1, 0, 0), (1, 1, 0), (1, 1, 1)]),
            "y": (1, [(0, 0, 0), (1, 0, 0), (1, 0, 1), (0, 0, 1)]), "Y": (1, [(0, 1, 1), (1, 1, 1), (1, 1, 0), (0, 1, 0)]),
            "z": (2, [(1, 0, 0), (0, 0, 0), (0, 1, 0), (1, 1, 0)]), "Z": (2, [(0, 0, 1), (1, 0, 1), (1, 1, 1), (0, 1, 1)]),
        }
        for k, (ax, q) in faces.items():
            if k not in skip:
                self.quad(*[P(*ijk, ax) for ijk in q], mat, front)
        if not c:
            return
        mid = np.array([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2])
        for a, b in ((0, 1), (0, 2), (1, 2)):
            o = 3 - a - b
            for i in (0, 1):
                for j in (0, 1):
                    def at(face, end):
                        ijk = [0, 0, 0]
                        ijk[a], ijk[b], ijk[o] = i, j, end
                        return np.array(P(*ijk, face))
                    q = [at(a, 0), at(b, 0), at(b, 1), at(a, 1)]
                    n = np.cross(q[1] - q[0], q[3] - q[0])
                    if np.dot(n, sum(q) / 4 - mid) < 0:
                        q.reverse()
                    self.quad(*q, mat, front)


def load(path):
    hall = json.load(open(path))
    rows, seats = [], []
    z, y, first = hall["firstRowZ"], 0.0, True
    for si, s in enumerate(hall["sections"]):
        w = sum(s["blocks"]) * s["seatWidth"] + (len(s["blocks"]) - 1) * hall["aisle"]
        for row in s["rows"]:
            if not first:
                z += s["pitch"]
                y += s["rise"]
            first = False
            x, edges = -w / 2, []
            for b in s["blocks"]:
                edges.append((x, x + b * s["seatWidth"]))
                for _ in range(b):
                    seats.append((si, x + s["seatWidth"] / 2, y, z))
                    x += s["seatWidth"]
                x += hall["aisle"]
            rows.append(dict(row=row, z=z, y=y, pitch=s["pitch"], rise=s["rise"], edges=edges, section=si))
    return hall, rows, seats


def dims(hall, rows):
    half = max(e[-1][1] for e in (r["edges"] for r in rows)) + 1.35
    depth = rows[-1]["z"] + 2.3
    height = max(hall["screen"]["bottom"] + hall["screen"]["height"] + 1.5, rows[-1]["y"] + 4.4)
    return half, depth, height


def build(hall, rows):
    """Returns the static hall and a list of lamps for the bake."""
    m = Mesh()
    lamps = []
    W, D, H = dims(hall, rows)
    BACK = 0.48  # a row's floor ends this far behind its seat line
    tiers = []
    for i, r in enumerate(rows):
        z0 = -0.6 if i == 0 else rows[i - 1]["z"] + BACK
        z1 = r["z"] + BACK if i < len(rows) - 1 else D
        tiers.append((z0, z1, r["y"]))
    floor_at = lambda z: next((y for z0, z1, y in tiers if z < z1), tiers[-1][2])

    # Stepped carpet floor, with a metal nosing on each riser.
    for i, (z0, z1, y) in enumerate(tiers):
        n = max(1, round((z1 - z0) / 1.5))
        for k in range(n):
            a, b = z0 + (z1 - z0) * k / n, z0 + (z1 - z0) * (k + 1) / n
            m.quad((-W, y, b), (W, y, b), (W, y, a), (-W, y, a), "carpet")
        if i:
            below = tiers[i - 1][2]
            m.quad((W, below, z0), (-W, below, z0), (-W, y, z0), (W, y, z0), "carpet")
            m.box((-W, y - 0.03, z0 - 0.012), (W, y + 0.006, z0 + 0.03), "metal", "xXy")

    # Half steps in every aisle, each with a small light set in its edge.
    for i, (z0, _, y) in enumerate(tiers[1:], 1):
        below = tiers[i - 1][2]
        e = rows[i]["edges"]
        aisles = [(-W + 0.05, e[0][0] - 0.12)] + [(a[1] + 0.12, b[0] - 0.12) for a, b in zip(e, e[1:])] + [(e[-1][1] + 0.12, W - 0.05)]
        for a, b in aisles:
            mid = (below + y) / 2
            if y - below > 0.2:
                m.box((a, below, z0 - 0.34), (b, mid, z0), "carpet", "yZ")
                m.box((a, mid - 0.025, z0 - 0.35), (b, mid + 0.005, z0 - 0.31), "metal", "xXy")
                m.box((a + 0.06, mid - 0.05, z0 - 0.352), (b - 0.06, mid - 0.032, z0 - 0.34), "led", "xXyYZ")
            m.box((a + 0.06, y - 0.055, z0 - 0.014), (b - 0.06, y - 0.036, z0), "led", "xXyYZ")

    # Side walls: timber dado that climbs with the floor, padded fabric panels, lamp bays.
    bay = 1.18
    n = int(round((D + 0.2) / bay))
    step = (D + 0.2) / n
    for s in (-1, 1):
        wall = s * W
        q = [(wall, 0, -0.6), (wall, 0, D), (wall, H, D), (wall, H, -0.6)]
        m.quad(*(q[::-1] if s < 0 else q), "black")

        def proud(z0, z1, y0, y1, d, mat, c=0.02):
            lo, hi = sorted((wall, wall - s * d))
            m.box((lo, y0, z0), (hi, y1, z1), mat, "x" if s < 0 else "X", c=c)

        for i in range(n):
            z0, z1 = -0.2 + i * step, -0.2 + (i + 1) * step
            base = floor_at(z1 - 0.01)
            top = H - 0.35
            lit = i % 3 == 1
            door = i == 1 or i == 2
            if door:
                if i == 1:
                    dz1 = z1 + step
                    proud(z0 + 0.1, dz1 - 0.1, 0, 2.35, 0.05, "wood", 0.01)
                    for a, b in ((z0 + 0.2, (z0 + dz1) / 2 - 0.01), ((z0 + dz1) / 2 + 0.01, dz1 - 0.2)):
                        proud(a, b, 0.02, 2.22, 0.08, "metal", 0.012)
                    c = (z0 + dz1) / 2
                    proud(c - 0.34, c + 0.34, 2.5, 2.72, 0.09, "black", 0.01)
                    lo, hi = sorted((wall - s * 0.0905, wall - s * 0.092))
                    m.box((lo, 2.515, c - 0.32), (hi, 2.705, c + 0.32), "exit", "yYzZ" + ("x" if s < 0 else "X"))
                    lamps.append(dict(kind="point", p=(wall - s * 0.3, 2.6, c), e=1.6, c=(0.1, 1, 0.4), g="always"))
                dado = 2.95
            else:
                dado = base + 1.05
                proud(z0 + 0.008, z1 - 0.008, base + 0.12, dado, 0.045, "wood", 0.008)
                proud(z0, z1, base, base + 0.12, 0.055, "black", 0.004)
            if lit and not door:
                # A slim bay of timber battens with an up-and-down light.
                b = 0.075
                k = int((z1 - z0 - 0.1) / b)
                for j in range(k):
                    a = z0 + 0.05 + j * b
                    proud(a, a + 0.042, dado + 0.03, top, 0.05, "wood", 0.006)
                c, y = (z0 + z1) / 2, base + 2.5
                proud(c - 0.07, c + 0.07, y - 0.17, y + 0.17, 0.17, "metal", 0.015)
                for up in (-1, 1):
                    yy = y + up * 0.171
                    x0, x1 = sorted((wall - s * 0.03, wall - s * 0.14))
                    q = [(x0, yy, c + 0.05), (x1, yy, c + 0.05), (x1, yy, c - 0.05), (x0, yy, c - 0.05)]
                    m.quad(*(q if up > 0 else q[::-1]), "lamp")
                    lamps.append(dict(kind="spot", p=(wall - s * 0.13, yy + up * 0.02, c), d=(s * 0.16, up, 0), e=95 if up > 0 else 60, angle=95, c=(1, 0.66, 0.36), g="house"))
            else:
                cuts = [dado + 0.03, dado + 0.03 + (top - dado) * (0.36 if i % 2 else 0.58), top]
                for j, (a, b) in enumerate(zip(cuts, cuts[1:])):
                    proud(z0 + 0.012, z1 - 0.012, a + 0.012, b - 0.012, 0.1 if (i + j) % 2 else 0.055, "panel_a" if (i + j) % 3 else "panel_b", 0.03)
        # Surround speakers.
        for k in (0.42, 0.62, 0.82):
            z = -0.2 + step * (round(k * n) + 0.5)
            if round(k * n) % 3 == 1:
                z += step
            y = min(floor_at(z) + 4.0, H - 1.3)
            lo, hi = sorted((wall - s * 0.12, wall - s * 0.42))
            m.box((lo, y, z - 0.24), (hi, y + 0.52, z + 0.24), "black", c=0.03)

    # Back wall with the projection window.
    yb = tiers[-1][2]
    m.quad((W, yb, D), (-W, yb, D), (-W, H, D), (W, H, D), "black")
    k = 14
    for i in range(k):
        a, b = -W + 2 * W * i / k, -W + 2 * W * (i + 1) / k
        m.box((a, yb, D - 0.055), (b, yb + 0.12, D), "black", "Z")
        m.box((a + 0.008, yb + 0.12, D - 0.045), (b - 0.008, yb + 1.05, D), "wood", "Z", c=0.008)
        top = H - 0.35
        if i in (6, 7):
            m.box((a + 0.012, yb + 1.09, D - 0.08), (b - 0.012, yb + 2.35, D), "panel_a", "Z", c=0.03)
        else:
            cut = yb + 1.08 + (top - yb - 1.08) * (0.4 if i % 2 else 0.6)
            m.box((a + 0.012, yb + 1.09, D - (0.1 if i % 2 else 0.055)), (b - 0.012, cut - 0.012, D), "panel_a", "Z", c=0.03)
            m.box((a + 0.012, cut + 0.012, D - (0.055 if i % 2 else 0.1)), (b - 0.012, top, D), "panel_b" if i % 3 == 0 else "panel_a", "Z", c=0.03)
    m.box((-0.75, yb + 2.6, D - 0.1), (0.75, yb + 3.3, D), "black", "Z", c=0.02)
    m.box((-0.62, yb + 2.7, D - 0.104), (0.62, yb + 3.2, D - 0.1), "booth", "xXyYZ")

    # Ceiling: dark deck with hanging rafts, light hidden on top of each.
    m.quad((-W, H, -0.6), (W, H, -0.6), (W, H, D), (-W, H, D), "black")
    rafts = max(2, round((D - 2.4) / 5.1))
    span = (D - 2.4) / rafts
    for i in range(rafts):
        z0, z1 = 1.6 + i * span + 0.28, 1.6 + (i + 1) * span - 0.28
        x = W - 1.15
        m.box((-x, H - 0.62, z0), (x, H - 0.44, z1), "ceiling", c=0.02)
        for sx in (-1, 1):
            lamps.append(dict(kind="area", p=(sx * (x - 0.12), H - 0.42, (z0 + z1) / 2), d=(sx * 0.6, 1, 0), size=(z1 - z0 - 0.2, 0.05), e=110, c=(1, 0.7, 0.42), g="house"))
        for sz in (z0, z1):
            lamps.append(dict(kind="area", p=(0, H - 0.42, sz + (0.1 if sz == z0 else -0.1)), d=(0, 1, -0.6 if sz == z0 else 0.6), size=(0.05, 2 * x - 0.4), e=130, c=(1, 0.7, 0.42), g="house", flip=True))
        for sx in (-0.72, -0.24, 0.24, 0.72):
            for sz in (0.28, 0.72):
                px, pz = sx * x, z0 + (z1 - z0) * sz
                m.box((px - 0.085, H - 0.624, pz - 0.085), (px + 0.085, H - 0.62, pz + 0.085), "lamp", "xXYzZ")
                lamps.append(dict(kind="spot", p=(px, H - 0.65, pz), d=(0, -1, 0), e=420 * (H / 8.66) ** 2, angle=96, c=(1, 0.79, 0.56), g="house"))

    # Screen end: black surround, low stage, curtains.
    sw, sh, sb = hall["screen"]["width"], hall["screen"]["height"], hall["screen"]["bottom"]
    m.quad((-W, 0, -0.25), (W, 0, -0.25), (W, H, -0.25), (-W, H, -0.25), "black", front=True)
    m.box((-W, 0, -0.25), (W, 0.42, 0.75), "wood", "xXyz", front=True)
    for a, b, c, d in ((-sw / 2 - 0.35, -sw / 2, sb - 0.35, sb + sh + 0.35), (sw / 2, sw / 2 + 0.35, sb - 0.35, sb + sh + 0.35),
                       (-sw / 2, sw / 2, sb - 0.35, sb), (-sw / 2, sw / 2, sb + sh, sb + sh + 0.35)):
        m.box((a, c, -0.2), (b, d, 0.12), "black", "z", front=True)
    for s in (-1, 1):
        x0, x1 = sw / 2 + 0.42, W - 0.05
        k = 72
        t = np.linspace(0, 1, k + 1)
        xs = x0 + (x1 - x0) * t
        zs = 0.26 + 0.1 * np.sin(t * 2 * np.pi * 8.5) + 0.025 * np.sin(t * 31 + 1)
        ys = np.linspace(0.44, H - 0.4, 7)
        for i in range(k):
            for a, b in zip(ys, ys[1:]):
                q = [(s * xs[i], a, zs[i]), (s * xs[i + 1], a, zs[i + 1]), (s * xs[i + 1], b, zs[i + 1]), (s * xs[i], b, zs[i])]
                m.quad(*(q if s > 0 else q[::-1]), "curtain", front=True)
    return m, lamps


# ---- Seats -----------------------------------------------------------------

UPHOLSTERY, SHELL, TIMBER = 0, 1, 2


def pad(size, n, power, shape=None):
    """A soft block: a gridded box pushed towards a superellipsoid, then shaped by `shape(p, u)`."""
    nx, ny, nz = n
    verts, index, faces = [], {}, []

    def vid(i, j, k):
        if (i, j, k) not in index:
            index[i, j, k] = len(verts)
            verts.append((i / nx * 2 - 1, j / ny * 2 - 1, k / nz * 2 - 1))
        return index[i, j, k]

    for i in range(nx):
        for j in range(ny):
            faces.append([vid(i + 1, j, 0), vid(i, j, 0), vid(i, j + 1, 0), vid(i + 1, j + 1, 0)])
            faces.append([vid(i, j, nz), vid(i + 1, j, nz), vid(i + 1, j + 1, nz), vid(i, j + 1, nz)])
    for i in range(nx):
        for k in range(nz):
            faces.append([vid(i, 0, k), vid(i + 1, 0, k), vid(i + 1, 0, k + 1), vid(i, 0, k + 1)])
            faces.append([vid(i, ny, k + 1), vid(i + 1, ny, k + 1), vid(i + 1, ny, k), vid(i, ny, k)])
    for j in range(ny):
        for k in range(nz):
            faces.append([vid(0, j, k), vid(0, j, k + 1), vid(0, j + 1, k + 1), vid(0, j + 1, k)])
            faces.append([vid(nx, j, k + 1), vid(nx, j, k), vid(nx, j + 1, k), vid(nx, j + 1, k + 1)])
    u = np.array(verts)
    # Crowd the grid towards the edges, where the curvature is.
    u = np.sign(u) * (1 - (1 - np.abs(u)) ** 1.7)
    half = np.array(size) / 2
    p = u * half
    r = power  # corner radius
    inner = np.clip(p, -(half - r), half - r)
    d = p - inner
    length = np.linalg.norm(d, axis=1, keepdims=True)
    on = np.sum(np.abs(u) > 0.999, axis=1, keepdims=True) > 0
    p = np.where(on & (length > 1e-9), inner + d / np.maximum(length, 1e-9) * r, p)
    if shape:
        p = shape(p, u)
    return p, np.array(faces)


def rot_x(p, a, pivot):
    c, s = np.cos(a), np.sin(a)
    q = p - pivot
    return np.stack([q[:, 0], c * q[:, 1] - s * q[:, 2], s * q[:, 1] + c * q[:, 2]], 1) + pivot


def seat(width, recliner=False):
    """One seat facing the screen (-z). Returns vertices, quads, part ids and fold flags."""
    V, F, part, fold = [], [], [], []
    count = 0

    def add(pf, kind, folds=False):
        nonlocal count
        p, f = pf
        V.append(p)
        F.append(f + count)
        part.append(np.full(len(p), kind))
        fold.append(np.full(len(p), float(folds)))
        count += len(p)

    arm = 0.05 if not recliner else 0.09
    w = width - 2 * arm - 0.012
    tilt = 0.2 if not recliner else 0.34
    pivot = np.array([0, 0.42, 0.2])

    def cushion(p, u):
        q = p.copy()
        top = u[:, 1] > 0
        crown = (1 - u[:, 0] ** 4) * (1 - np.abs(u[:, 2]) ** 3)
        q[:, 1] += np.where(top, 0.022 * crown - 0.012, 0)
        q[:, 1] -= np.where(u[:, 2] < -0.35, ((-u[:, 2] - 0.35) / 0.65) ** 2 * 0.035, 0)
        q[:, 1] += np.where(top, 0.018 * np.abs(u[:, 0]) ** 3, 0)
        return q

    deep = 0.5 if not recliner else 0.58
    c = pad((w, 0.15, deep), (8, 3, 8), 0.05, cushion)
    c = (c[0] + [0, 0.405, -0.03], c[1])
    add(c, UPHOLSTERY, True)

    def backrest(lift, seams, round_top=False):
        def f(p, u):
            q = p.copy()
            face = u[:, 2] < 0
            wing = np.abs(u[:, 0]) ** 3
            q[:, 2] -= np.where(face, 0.032 * wing, -0.014 * wing)
            belly = np.exp(-((u[:, 1] - lift) / 0.45) ** 2)
            q[:, 2] -= np.where(face, 0.03 * belly * (1 - wing), 0)
            for s in seams:
                q[:, 2] += np.where(face & (np.abs(u[:, 0]) < 0.97), 0.02 * np.exp(-((u[:, 1] - s) / 0.05) ** 2), 0)
            q[:, 0] *= 1 - 0.05 * np.clip(u[:, 1], 0, 1) ** 2
            if round_top:
                q[:, 1] -= 0.045 * np.clip(u[:, 1], 0, 1) * np.abs(u[:, 0]) ** 3
            return q
        return f

    high = 0.5 if not recliner else 0.52
    b = pad((w, high, 0.13), (10, 9, 3), 0.045, backrest(-0.35, (0.12,)))
    add((rot_x(b[0] + [0, 0.42 + high / 2, 0.245], tilt, pivot), b[1]), UPHOLSTERY)
    head = pad((w * 0.98, 0.245, 0.14), (10, 5, 3), 0.055, backrest(0.1, (), True))
    add((rot_x(head[0] + [0, 0.42 + high + 0.118, 0.236], tilt, pivot), head[1]), UPHOLSTERY)
    shell = pad((w * 0.97, high + 0.2, 0.03), (4, 5, 1), 0.012)
    add((rot_x(shell[0] + [0, 0.40 + (high + 0.2) / 2, 0.318], tilt, pivot), shell[1]), SHELL)

    for s in (-1, 1):
        x = s * (width / 2 - arm / 2 - 0.002)
        top = pad((arm, 0.055, 0.42), (3, 2, 6), 0.02)
        add((top[0] + [x, 0.625, -0.02], top[1]), UPHOLSTERY)
        side = pad((arm * 0.78, 0.5, 0.36), (1, 2, 3), 0.012)
        add((side[0] + [x, 0.36, 0.02], side[1]), TIMBER)
        foot = pad((arm * 0.9, 0.1, 0.42), (1, 1, 2), 0.01)
        add((foot[0] + [x, 0.05, 0.03], foot[1]), SHELL)
    base = pad((w * 0.9, 0.1, 0.34), (2, 1, 2), 0.012)
    add((base[0] + [0, 0.3, 0.03], base[1]), SHELL)
    if recliner:
        rest = pad((w, 0.12, 0.32), (8, 3, 5), 0.045, cushion)
        add((rot_x(rest[0] + [0, 0.37, -0.47], 0.32, np.array([0, 0.40, -0.3])), rest[1]), UPHOLSTERY)
    return np.concatenate(V), np.concatenate(F), np.concatenate(part), np.concatenate(fold)
