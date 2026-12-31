"""Fetches the streets, buildings and parks round each stadium from OpenStreetMap, and packs them small for the web app.

    python3 tools/around.py                    every ground in web/venues
    python3 tools/around.py bengaluru-cricket  just one

Map data © OpenStreetMap contributors, ODbL. Heights come from the map where it has them and are guessed from the
building's size where it doesn't. Trees are scattered inside mapped parks and woods, and thinly along the streets.
"""
import json
import math
import random
import sys
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).parents[1]
CACHE = ROOT / "tools/.osm"
REACH = 520
# A circuit is over two kilometres long.
WIDE = 1080
ROADS = {"motorway": 16, "trunk": 16, "primary": 14, "secondary": 11, "tertiary": 9, "residential": 6, "unclassified": 6, "service": 4, "primary_link": 7, "trunk_link": 7}
QUERY = """[out:json][timeout:120];(way{at}[building];way{at}[highway~"^({roads})$"];way{at}[railway=rail];way{at}[leisure~"park|pitch|garden"];
way{at}[landuse];way{at}[natural];relation{at}[building];);out tags geom;"""


def fetch(name: str, lat: float, lon: float, reach: int) -> list[dict]:
    saved = CACHE / f"{name}.json"
    if not saved.exists():
        CACHE.mkdir(exist_ok=True)
        q = QUERY.replace("{at}", f"(around:{reach},{lat},{lon})").replace("{roads}", "|".join(ROADS))
        ask = urllib.request.Request("https://overpass-api.de/api/interpreter", urllib.parse.urlencode({"data": q}).encode(), {"User-Agent": "stadium-model/1.0"})
        with urllib.request.urlopen(ask, timeout=150) as r:
            saved.write_bytes(r.read())
    return json.loads(saved.read_text())["elements"]


def inside(x: float, z: float, ring: list) -> bool:
    hit = False
    for (ax, az), (bx, bz) in zip(ring, ring[1:] + ring[:1]):
        if (az > z) != (bz > z) and x < (bx - ax) * (z - az) / (bz - az) + ax:
            hit = not hit
    return hit


def area(ring: list) -> float:
    return abs(sum(ax * bz - bx * az for (ax, az), (bx, bz) in zip(ring, ring[1:] + ring[:1]))) / 2


def off(x: float, z: float, a, b) -> float:
    """Metres from a point to a stretch of road."""
    dx, dz = b[0] - a[0], b[1] - a[1]
    t = max(0, min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / ((dx * dx + dz * dz) or 1)))
    return math.hypot(x - a[0] - t * dx, z - a[1] - t * dz)


def clear(s: dict):
    """Whether something may stand at a point: not where the stadium does, nor on a circuit, its stands or its garages."""
    if not (track := s.get("circuit")):
        near = s["wall"]["radius"] + s.get("stretch", {}).get("by", 0) + 4
        return lambda x, z: math.hypot(x, z) >= near
    line, pits = track["line"], track["pits"]
    t, (px, pz) = math.radians(-pits["along"]), pits["at"]
    dx, dz = math.sin(t) * pits["long"] / 2, math.cos(t) * pits["long"] / 2
    keep = [(40, a, b) for a, b in zip(line, line[1:] + line[:1])] + [(70, r["a"], r["b"]) for r in track["runs"]]
    keep.append((pits["deep"], (px - dx, pz - dz), (px + dx, pz + dz)))
    return lambda x, z: all(off(x, z, a, b) > w for w, a, b in keep)


def number(text) -> float | None:
    try:
        return float(str(text).split()[0].rstrip("m"))
    except (ValueError, IndexError):
        return None


def pack(name: str, s: dict) -> dict:
    lat, lon = s["place"]["lat"], s["place"]["lon"]
    ew, ns = 111320 * math.cos(math.radians(lat)), 110574
    chance = random.Random(name)
    reach, free = WIDE if "circuit" in s else REACH, clear(s)
    houses, roads, greens, water = [], [], [], []
    for e in fetch(name, lat, lon, reach):
        t = e.get("tags", {})
        lines = [e["geometry"]] if "geometry" in e else [m["geometry"] for m in e.get("members", []) if m.get("role") == "outer" and "geometry" in m]
        for line in lines:
            p = [(round((g["lon"] - lon) * ew, 1), round(-(g["lat"] - lat) * ns, 1)) for g in line if g]
            if "building" in t:
                p = p[:-1] if p[0] == p[-1] else p
                size = area(p)
                if len(p) < 3 or size < 25 or not all(free(*q) for q in p) or inside(0, 0, p):
                    continue
                tall = number(t.get("height")) or (number(t.get("building:levels")) or 0) * 3.3 or chance.uniform(6, 11) + min(10, size / 220)
                houses.append((round(tall, 1), p))
            elif t.get("highway") in ROADS:
                roads.append((ROADS[t["highway"]], p))
            elif t.get("railway"):
                roads.append((3, p))
            elif t.get("natural") == "water" or t.get("landuse") in ("basin", "reservoir"):
                water.append(p)
            elif t.get("leisure") in ("park", "garden", "pitch") or t.get("landuse") in ("grass", "forest", "recreation_ground", "meadow", "village_green", "cemetery") or t.get("natural") in ("wood", "scrub", "tree_row", "grassland"):
                greens.append((0 if t.get("leisure") == "pitch" or t.get("landuse") == "recreation_ground" else 1, p))
    trees = []
    parks = [p for thick, p in greens if thick]
    bare = [p for thick, p in greens if not thick]
    most = 1500 if "circuit" in s else 4000  # Buddh sits on open scrub.
    for _ in range(20000):
        b, r = chance.random() * 2 * math.pi, reach * math.sqrt(chance.random())
        x, z = r * math.sin(b), r * math.cos(b)
        if len(trees) >= most or not free(x, z):
            continue
        lush = any(inside(x, z, p) for p in parks)
        if chance.random() > (0.8 if lush else 0.3) or any(inside(x, z, p) for p in bare + water):
            continue
        if any(inside(x, z, p) for _, p in houses) or any(off(x, z, a, c) < w / 2 + 1.5 for w, p in roads for a, c in zip(p, p[1:])):
            continue
        trees.append((round(x), round(z)))
    flat = lambda p: [round(v, 1) for q in p for v in q]  # noqa: E731
    return {"houses": [[h, *flat(p)] for h, p in houses], "roads": [[w, *flat(p)] for w, p in roads], "greens": [flat(p) for _, p in greens], "water": [flat(p) for p in water], "trees": flat(trees)}


if __name__ == "__main__":
    out = ROOT / "web/public/venues/around"
    out.mkdir(exist_ok=True)
    for f in sorted((ROOT / "web/venues").glob("*-*.json")):
        if len(sys.argv) > 1 and f.stem not in sys.argv[1:]:
            continue
        made = pack(f.stem, json.loads(f.read_text()))
        (out / f.name).write_text(json.dumps(made, separators=(",", ":")))
        print(f.stem, {k: len(v) for k, v in made.items()}, f"{(out / f.name).stat().st_size // 1024} KB")
