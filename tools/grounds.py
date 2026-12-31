"""Writes web/venues/<city>-<sport>.json for every ground except Bengaluru cricket, which was drawn by hand.

    python3 tools/grounds.py

Measured: centres and outlines from OpenStreetMap, and where stands and roofs start and stop from satellite views at a
known scale. Read off public seating plans: which stands there are, their order and how many tiers. Estimated: tier
heights, row depths and row counts, fitted to those outlines and to the published capacity. The sources and what is
estimated at each ground are in docs/grounds.md. Stands named after people get plain names.
"""
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).parents[1]
VENUES = ROOT / "web/venues"
sys.path.insert(0, str(ROOT / "api"))


def bank(r, y, pitch, rise, *seats):
    return {"r": r, "y": y, "pitch": pitch, "rise": rise, "seats": [list(s) for s in seats]}


def stand(code, name, at, price, *banks, panels=None):
    return {"code": code, "name": name, "from": at[0], "to": at[1], "price": price, **({"panels": panels} if panels else {}), "banks": list(banks)}


def roof(at, look, *line, tint=None):
    return {"from": at[0], "to": at[1], "look": look, **({"tint": tint} if tint else {}), "line": [list(p) for p in line]}


def compass(along, by, field, r):
    """Turns compass bearings into the evenly spread angles a long ground uses. See place in web/lib/stadium.ts."""
    bend = 90 * (math.pi / 2 * field) / (math.pi / 2 * field + by)

    def one(b):
        t = (b - along + 180) % 360 - 180
        off = math.radians(180 - abs(t) if abs(t) > 90 else abs(t))
        # Out along the bearing until it is r from the spine.
        if by * math.tan(off) >= r and off < math.pi / 2 or off == math.pi / 2:
            f = 90 - r / math.tan(off) / by * (90 - bend)
        else:
            far = by * math.cos(off) + math.sqrt(r * r - (by * math.sin(off)) ** 2)
            f = math.degrees(math.atan2(far * math.sin(off), far * math.cos(off) - by)) / 90 * bend
        return along + math.copysign(180 - f if abs(t) > 90 else f, t)

    def span(a, b):
        a, b = one(a), one(b)
        a, b = a % 360, b % 360
        return round(a, 2), round(b if b > a else b + 360, 2)
    return span


def hyderabad_cricket():
    # The two pavilion ends have terraces over two floors of boxes; east and west are two big tiers.
    stands = []
    for code, name, at in (("N", "North", (329, 385)), ("S", "South", (112, 236))):
        at = (at[0] + 0.7, at[1] - 0.7)
        stands += [
            stand(code, f"{name} Pavilion", at, 2500, bank(78, 1.3, 0.85, 0.3, ("grey", 3), ("orange", 8))),
            stand(f"{code}1", f"{name} Boxes 1", at, 9000, bank(88, 5.6, 0.95, 0.3, ("orange", 3))),
            stand(f"{code}2", f"{name} Boxes 2", at, 9000, bank(89.5, 9.4, 0.95, 0.3, ("orange", 3))),
            stand(f"{code}T", f"{name} Terrace", at, 1500, bank(91.5, 13.4, 0.85, 0.42, ("orange", 11)), bank(101.8, 18.4, 0.85, 0.42, ("orange", 9))),
        ]
    for code, name, at in (("E", "East", (25, 112)), ("W", "West", (236, 329))):
        at = (at[0] + 0.7, at[1] - 0.7)
        stands += [
            stand(f"{code}G", f"{name} Ground Floor", at, 1250, bank(78, 1.3, 0.8, 0.29, ("grey", 3), ("orange", 17))),
            stand(f"{code}F", f"{name} First Floor", at, 800, bank(92, 8.6, 0.85, 0.44, ("orange", 21))),
        ]
    return {
        "place": {"lat": 17.406546, "lon": 78.550460}, "field": {"radius": 74, "rope": 68, "turn": -10}, "wall": {"radius": 116},
        "steel": "#d9d6cc", "mast": "#8b8f92", "top": 34, "stands": stands,
        "roofs": [roof((25, 112), "fabric", (86, 24.5), (100, 25), (114, 21.5)), roof((112, 236), "fabric", (87, 31), (100, 31.5), (114, 27)),
                  roof((236, 329), "fabric", (86, 24.5), (100, 25), (114, 21.5)), roof((329, 385), "fabric", (87, 31), (100, 31.5), (114, 27))],
        "masts": [[92, -92, 50], [92, 92, 50], [-92, 92, 50], [-92, -92, 50]],
    }


def chennai_cricket():
    # Twelve separate stands with gaps for the sea breeze. The three on the east, by the railway, are shallow.
    stands, roofs = [], []
    for code, at in (("G", (279.5, 304.5)), ("H", (255, 276)), ("I", (225, 249))):
        stands += [stand(f"{code}L", f"{code} Lower", at, 1500, bank(78, 1.3, 0.8, 0.25, ("yellow", 27))),
                   stand(f"{code}B", f"{code} Boxes", at, 7000, bank(95, 9, 0.95, 0.3, ("yellow", 2))),
                   stand(f"{code}U", f"{code} Upper", at, 1200, bank(97, 12.4, 0.86, 0.5, ("yellow", 22)))]
        roofs.append(roof(at, "fabric", (92, 31), (104, 31.5), (120, 27)))
    for code, at in (("F", (315, 339.5)), ("E", (342.5, 368)), ("D", (12, 37.5))):
        stands += [stand(f"{code}L", f"{code} Lower", at, 2000, bank(78, 1.3, 0.8, 0.27, ("yellow", 14))),
                   stand(f"{code}B", f"{code} Boxes", at, 7000, bank(90, 6.4, 0.95, 0.3, ("yellow", 4))),
                   stand(f"{code}U", f"{code} Upper", at, 1200, bank(95, 11, 0.86, 0.5, ("yellow", 24)))]
        roofs.append(roof(at, "fabric", (91, 30.5), (103, 31), (119, 26.5)))
    for code, at in (("C", (48, 71)), ("B", (75, 97)), ("A", (102, 128))):
        stands += [stand(f"{code}L", f"{code} Lower", at, 1500, bank(78, 1.3, 0.78, 0.25, ("yellow", 21))),
                   stand(f"{code}U", f"{code} Upper", at, 1200, bank(88.5, 8.2, 0.84, 0.46, ("yellow", 11)))]
        roofs.append(roof(at, "fabric", (85, 19.5), (92, 20), (100.5, 17)))
    stands += [stand("K", "Pavilion", (138, 191), 5000, bank(78, 1.3, 0.85, 0.28, ("yellow", 11))),
               stand("KT", "Pavilion Terrace", (138, 191), 3000, bank(90, 9.4, 0.88, 0.44, ("yellow", 18))),
               stand("KB", "Terrace Boxes", (138, 191), 8000, bank(107.5, 19.6, 0.95, 0.3, ("yellow", 3))),
               stand("M", "Members' Ground", (193, 220), 3000, bank(78, 1.3, 0.85, 0.28, ("yellow", 11))),
               stand("MT", "Members' Terrace", (193, 220), 2500, bank(90, 9.4, 0.88, 0.44, ("yellow", 21)))]
    roofs += [roof((138, 191), "fabric", (87, 28.5), (100, 29), (117, 25.5)), roof((193, 220), "fabric", (87, 28.5), (100, 29), (117, 25.5))]
    return {
        "place": {"lat": 13.062812, "lon": 80.279319}, "field": {"radius": 75, "rope": 68, "turn": -3}, "wall": {"radius": 121},
        "steel": "#dcdcd6", "mast": "#8d9196", "top": 35, "stands": stands, "roofs": roofs,
        "masts": [[95, -88, 52], [97, 85, 52], [-88, 96, 52], [-96, -88, 52]],
    }


def mumbai_cricket():
    # Tight streets on every side, so the tiers are stacked almost straight up. Three levels in the north, two east and west.
    n, m = (295.5, 364.5), (365.5, 409)
    stands = []
    for code, name, at in (("T", "North-West", n), ("V", "North", m)):
        stands += [stand(f"{code}1", f"{name} Level 1", at, 2000, bank(74, 1.3, 0.8, 0.27, ("grey", 15))),
                   stand(f"{code}2", f"{name} Level 2", at, 2500, bank(84.5, 8, 0.85, 0.36, ("sky", 10))),
                   stand(f"{code}3", f"{name} Level 3", at, 1200, bank(91, 14.8, 0.85, 0.48, ("sky", 19)))]
    for code, name, at, r, k in (("G", "East", (53, 110), 85.5, 12), ("M", "West", (235, 291), 78, 10)):
        stands += [stand(f"{code}1", f"{name} Level 1", at, 1800, bank(74, 1.3, 0.8, 0.27, ("grey", 17 if code == "G" else 13))),
                   stand(f"{code}2", f"{name} Level 2", at, 1500, bank(r, 8.4, 0.82, 0.46, ("sky", k)))]
    stands += [stand("D1", "South-East Level 1", (113, 139), 1800, bank(74, 1.3, 0.8, 0.27, ("grey", 14))),
               stand("D2", "South-East Level 2", (113, 139), 2200, bank(82.5, 7.4, 0.85, 0.36, ("sky", 9))),
               stand("D3", "South-East Level 3", (113, 139), 1200, bank(87, 13.6, 0.85, 0.46, ("sky", 12))),
               stand("C1", "Pavilion", (141, 172), 3500, bank(74, 1.3, 0.8, 0.27, ("grey", 14))),
               stand("C2", "Pavilion Boxes 1", (141, 172), 9000, bank(86, 6.8, 0.95, 0.3, ("sky", 3))),
               stand("C3", "Pavilion Boxes 2", (141, 172), 9000, bank(87, 11, 0.95, 0.3, ("sky", 3))),
               stand("S2", "Grand Stand Level 2", (174, 196.5), 4000, bank(79, 5.6, 0.85, 0.32, ("sky", 8))),
               stand("S3", "Grand Stand Level 3", (174, 196.5), 3000, bank(84.5, 11.2, 0.85, 0.4, ("sky", 8))),
               stand("S4", "Grand Stand Level 4", (174, 196.5), 2000, bank(89.5, 17, 0.85, 0.46, ("sky", 9))),
               stand("R1", "South-West Level 1", (198.5, 232), 2000, bank(74, 1.3, 0.8, 0.27, ("grey", 14))),
               stand("R2", "South-West Level 2", (198.5, 232), 2500, bank(82.5, 7.4, 0.85, 0.36, ("sky", 9))),
               stand("R3", "South-West Level 3", (198.5, 232), 1200, bank(87, 13.6, 0.85, 0.46, ("sky", 12)))]
    return {
        "place": {"lat": 18.938927, "lon": 72.825743}, "field": {"radius": 71, "rope": 65, "turn": 0}, "wall": {"radius": 112},
        "steel": "#8d9aa6", "mast": "#a9b4bf", "top": 34, "stands": stands,
        "roofs": [roof((295.5, 409), "fabric", (90, 30.5), (98, 31), (110, 27.8), tint="#e6dfcc"), roof((53, 110), "fabric", (86, 20), (90, 20.4), (98, 18.4), tint="#e6dfcc"),
                  roof((113, 232), "fabric", (85, 27), (90, 27.4), (100, 24.6), tint="#e6dfcc"), roof((235, 291), "fabric", (77, 19), (82, 19.4), (89, 17.4), tint="#e6dfcc")],
        "masts": [[74, -88, 55], [80, 78, 55], [-74, 82, 55], [-72, -90, 55]],
    }


def delhi_cricket():
    # Separate buildings, none of them with a roof. Rows of the open tiers are counted from satellite views; the floors
    # under them can't be seen from above, so those come from photos. Hill A and Hill B are the red stand and the lawn.
    east, west, ne, mid, nw, club, old = (25, 102), (229, 286), (342, 383.5), (329, 341), (301, 328), (212, 228), (147, 168)
    stands = [
        stand("EG", "East Ground Floor", east, 1250, bank(75, 1.3, 0.9, 0.3, ("blue", 12)), bank(87.3, 5.3, 0.9, 0.36, ("blue", 9))),
        stand("EF", "East First Floor", east, 1100, bank(93.5, 10.4, 0.85, 0.4, ("orange", 9))),
        stand("ES", "East Second Floor", east, 900, bank(95.2, 14.4, 0.9, 0.42, ("green", 9)), bank(104.4, 18.6, 0.9, 0.42, ("green", 8))),
        stand("NEG", "North-East Ground Floor", ne, 1500, bank(75, 1.3, 0.8, 0.28, ("blue", 11))),
        stand("NE1", "North-East First Floor", ne, 2000, bank(80, 6.3, 0.85, 0.34, ("orange", 5))),
        stand("NE2", "North-East Second Floor", ne, 2500, bank(81.5, 10, 0.85, 0.36, ("orange", 6))),
        stand("NE3", "North-East Third Floor", ne, 1100, bank(83, 13.9, 0.85, 0.44, ("green", 8))),
        stand("NC2", "North Centre Second Floor", mid, 3000, bank(80, 10, 0.85, 0.36, ("orange", 4))),
        stand("NC3", "North Centre Third Floor", mid, 1500, bank(81.5, 13.9, 0.85, 0.44, ("orange", 5))),
        stand("NWG", "North-West Ground Floor", nw, 1500, bank(75, 1.3, 0.8, 0.28, ("blue", 9))),
        stand("NW1", "North-West First Floor", nw, 2000, bank(78.5, 5.8, 0.85, 0.34, ("orange", 5))),
        stand("NW2", "North-West Second Floor", nw, 2500, bank(79.5, 9.6, 0.85, 0.36, ("orange", 5))),
        stand("NW3", "North-West Third Floor", nw, 1100, bank(81, 13.4, 0.85, 0.44, ("green", 7))),
        stand("WG", "West Ground Floor", west, 1250, bank(75.5, 1.3, 0.9, 0.3, ("blue", 17))),
        stand("WB1", "West Boxes Lower", west, 7000, bank(91, 8, 0.95, 0.3, ("blue", 3))),
        stand("WB2", "West Boxes Upper", west, 7000, bank(92, 11.6, 0.95, 0.3, ("blue", 3))),
        stand("WS", "West Third Floor", west, 900, bank(94.8, 15.2, 0.92, 0.42, ("green", 15))),
        stand("P1", "Pavilion", club, 6000, bank(75, 1.3, 0.85, 0.3, ("blue", 10))),
        stand("P2", "Pavilion Boxes", club, 9000, bank(86, 7.2, 0.95, 0.3, ("blue", 4))),
        stand("P3", "Pavilion Terrace", club, 4000, bank(90, 12, 0.9, 0.42, ("blue", 12))),
        stand("O1", "Old Clubhouse", old, 3500, bank(75, 1.3, 0.85, 0.3, ("cream", 11))),
        stand("O2", "Old Clubhouse Balcony", old, 5000, bank(85.5, 7, 0.95, 0.32, ("cream", 6))),
        stand("O3", "Old Clubhouse Third Floor", old, 3000, bank(92, 13.5, 0.9, 0.42, ("cream", 7))),
        stand("HA", "Lawn Stand", (108, 133), 750, bank(75, 1.3, 0.8, 0.34, ("red", 20))),
        stand("HB", "South-West Lawn", (173, 205), 600, bank(76, 1, 1, 0.12, ("green", 24))),
    ]
    return {
        "place": {"lat": 28.637776, "lon": 77.243094}, "field": {"radius": 72, "rope": 66, "turn": -20}, "wall": {"radius": 118},
        "mast": "#7f8386", "stands": stands, "roofs": [], "top": 30,
        "masts": [[42, -112, 52], [118, 34, 52], [60, 106, 52], [-52, 92, 52], [-114, -30, 52], [-66, -84, 52]],
    }


def kolkata_cricket():
    # A deep bowl. Only the east side and the south-west have roofs; the rest is open to the sky.
    lower, upper = (lambda n=29: bank(75, 1.3, 0.8, 0.29, ("mint", n))), (lambda n=30: bank(101, 12.6, 0.84, 0.44, ("mint", n)))
    boxes = lambda: bank(96.5, 9.5, 0.95, 0.3, ("cream", 3))  # noqa: E731
    two, cream = ["mint", "cream"], ["cream", "mint"]
    stands = []
    for code, at, box, price in (("D", (55, 92), False, 1500), ("C", (93, 130), True, 2000), ("B", (133, 160), True, 2500), ("L", (185, 235), True, 2000), ("K", (238, 268), True, 1500),
                                 ("H", (302, 326), False, 1000), ("G", (326, 349), False, 1000), ("F", (349, 374), False, 1000)):
        stands.append(stand(code, f"{code} Block", at, price, lower(24 if box else 29), panels=two))
        if box:
            stands.append(stand(f"{code}S", f"{code} Suites", at, 9000, boxes()))
        stands.append(stand(f"{code}1", f"{code}1 Block", at, round(price * 0.6 / 50) * 50, upper(), panels=cream))
    stands += [stand("CL", "Clubhouse Lower", (162, 183), 5000, bank(75, 1.3, 0.85, 0.3, ("cream", 16))), stand("CB", "Clubhouse Suites", (162, 183), 9000, bank(90, 8.4, 0.95, 0.3, ("cream", 3))),
               stand("CU", "Clubhouse Upper", (162, 183), 3500, bank(95, 12.6, 0.86, 0.42, ("cream", 24)))]
    for code, at in (("J", (270, 301)), ("E", (375, 412))):
        stands.append(stand(code, f"{code} Block", at, 900, bank(75, 1.3, 0.8, 0.29, ("mint", 27)), bank(98.5, 9.4, 0.84, 0.4, ("mint", 25)), panels=two))
    return {
        "place": {"lat": 22.564601, "lon": 88.343290}, "field": {"radius": 72, "rope": 66, "turn": -6}, "wall": {"radius": 131},
        "steel": "#e3e0d8", "mast": "#b8423a", "top": 39, "stands": stands,
        "roofs": [roof((55, 130), "concrete", (97, 35), (112, 36), (130, 31.5), tint="#96918a"), roof((185, 235), "concrete", (97, 35), (112, 36), (130, 31.5), tint="#96918a"),
                  roof((162, 183), "fabric", (94, 27.5), (118, 27))],
        "masts": [[97, -110, 62], [104, 104, 62], [-100, 106, 62], [-104, -104, 62]],
    }


def kochi(sport):
    # One bowl for both sports: straight sides, round ends, a folded metal roof the whole way round.
    span = compass(157, 17.5, 68.5, 90)
    # The club's plan has the long sides east and west: C on the east, B on the north end, D on the south.
    west = 247
    stands = []

    def lower(code, name, at, price, shades=("yellow", "blue")):
        stands.append(stand(code, name, span(*at), price, bank(71.5, 1.3, 0.85, 0.3, (shades[0], 9)), bank(81.5, 6, 0.85, 0.36, (shades[1], 7))))
    lower("V", "West Pavilion", (west - 9, west + 9), 3500)
    lower("A", "Block A", (west + 10, west + 48), 900)
    lower("E", "Block E", (west - 44, west - 10), 900)
    for i, at in enumerate(((297, 318), (319, 353), (354, 379))):
        lower(f"B{i + 1}", f"Block B{i + 1}", at, 600)
    for i, at in enumerate(((20, 48), (49, 85), (86, 114))):
        lower(f"C{i + 1}", f"Block C{i + 1}", at, 800)
    for i, at in enumerate(((115, 139), (140, 174), (175, 197))):
        lower(f"D{i + 1}", f"Block D{i + 1}", at, 600)
    for code, name, at, price in (("WG", "West Gallery", (205, 293), 500), ("NG", "North Gallery", (295, 379), 350), ("EG", "East Gallery", (21, 113), 450), ("SG", "South Gallery", (115, 203), 350)):
        stands.append(stand(code, name, span(*at), price, bank(90.5, 11.6, 0.95, 0.46, ("green", 20))))
    turn = -23
    ball = sport == "football"
    around = [math.sin(math.radians(b)) * 100 for b in (22, 112, 202, 292)], [-math.cos(math.radians(b)) * 100 for b in (22, 112, 202, 292)]
    return {
        "place": {"lat": 9.997240, "lon": 76.300850}, "stretch": {"along": 157, "by": 17.5},
        "field": {"radius": 68.5, "rope": 62, "turn": turn, **({"pitch": [105, 68]} if ball else {})}, "wall": {"radius": 116}, "steel": "#b9b4a6", "mast": "#9aa0a0", "top": 38, "stands": stands,
        "roofs": [roof((157, 517), "pale", (75, 31), (95, 29), (114, 24.5), tint="#b9694c")], "masts": [[round(x), round(z), 48] for x, z in zip(*around)],
    }


def bengaluru_football():
    span = compass(170, 37, 48, 70)
    n, w = (304, 398), (200, 302)
    mid = (74, 88)
    top = lambda k=15: bank(68, 8.2, 0.85, 0.44, ("blue", k))  # noqa: E731
    low = lambda k=17: bank(51, 1.2, 0.85, 0.3, ("orange", k))  # noqa: E731
    stands = [stand("NL", "North Lower", span(*n), 499, low()), stand("NU", "North Upper", span(*n), 299, top()),
              stand("EB", "East Lower B", span(40, 73), 699, low()), stand("EM", "East Lower Centre", span(*mid), 899, low()), stand("EA", "East Lower A", span(89, 133), 699, low()),
              stand("EU1", "East Upper North", span(40, 73), 449, top()), stand("EU2", "East Upper South", span(89, 133), 449, top()),
              stand("SC", "South-East Corner", span(135, 153), 349, low(16)), stand("SS", "South Terrace", span(154, 180), 299, low(16)), stand("SV", "South-West Corner", span(181, 198), 349, low(16)),
              stand("WP", "West Platinum", span(272, 302), 1500, low(14)), stand("WV", "West Pavilion", span(246, 271), 4000, low(14)), stand("WA", "West Lower A", span(222, 245), 1500, low(14)),
              stand("WB", "West Lower B", span(200, 221), 1200, low(14)), stand("WU", "West Upper", span(*w), 599, top())]
    line = (66, 21), (76, 20.4), (85, 17.6)
    return {
        "place": {"lat": 12.96966, "lon": 77.59348}, "stretch": {"along": 170, "by": 37}, "field": {"radius": 48, "rope": 0, "turn": -10, "pitch": [105, 68], "track": [84.39, 36.5]},
        "wall": {"radius": 87}, "steel": "#cfd3d2", "mast": "#c9cdd0", "stands": stands,
        "roofs": [roof(span(*n), "pale", *line, tint="#8f9aa6"), roof(span(40, 73), "pale", *line, tint="#a9bba9"), roof(span(89, 133), "pale", *line, tint="#a9bba9"), roof(span(*w), "pale", *line, tint="#a9bba9")],
        "masts": [[66, -92, 50], [86, 66, 50], [-60, 98, 50], [-84, -66, 50]],
    }


def hyderabad_football():
    # Rows are counted from above, through the gap in the east roof: nine, a walkway, then twelve. The pavilion on the
    # west has one bank of seats in front of a windowed wall. Green north, red east, blue south, as the photos show.
    span = compass(179, 41, 59, 75)
    front = lambda ink: bank(62.6, 1.2, 0.87, 0.3, (ink, 9))  # noqa: E731
    back = lambda ink: bank(73.4, 5.2, 0.92, 0.42, (ink, 12))  # noqa: E731
    stands = [stand(code, name, span(*at), price, bank(62.6, 1.2, 0.87, 0.34, ("red", 12)))
              for code, name, at, price in (("V", "West VIP", (236, 257), 1500), ("O", "West Lounge", (258, 282), 3000), ("P", "West Premium", (283, 304), 1200))]
    for code, name, at, price, ink in (("N", "North Block", (305, 415), 300, "green"), ("E1", "East Stand North", (56, 89.7), 400, "red"),
                                       ("E2", "East Stand South", (90.3, 124), 400, "red"), ("S", "South Block", (125, 235), 300, "blue")):
        stands += [stand(f"{code}F", f"{name} Front", span(*at), price, front(ink)), stand(code, name, span(*at), round(price * 0.8 / 50) * 50, back(ink))]
    return {
        "place": {"lat": 17.446236, "lon": 78.344131}, "stretch": {"along": 179, "by": 41}, "field": {"radius": 59, "rope": 0, "turn": -1, "pitch": [105, 68], "track": [84.39, 36.5]},
        "wall": {"radius": 93}, "steel": "#8d5b48", "mast": "#b9bcbc", "stands": stands,
        "roofs": [roof(span(97, 443), "pale", (62, 18), (76, 17.4), (91, 14.5), tint="#c98f78")], "masts": [[74, -88, 46], [74, 88, 46], [-74, 88, 46], [-74, -88, 46]],
    }


def chennai_football():
    span = compass(172, 33, 50, 75)
    edges = {"A": (244, 280), "B": (281, 322), "C": (323, 382), "D": (23, 63), "E": (64, 100), "F": (101, 142), "G": (143, 202), "H": (203, 243)}
    stands, roofs = [], []
    for i, (code, at) in enumerate(edges.items()):
        price = {"A": 1500, "E": 500}.get(code, 300)
        stands += [stand(f"{code}L", f"Block {code} Lower", span(*at), price, bank(53.5, 1.2, 0.82, 0.3, ("green", 21))), stand(f"{code}U", f"Block {code} Upper", span(*at), round(price * 0.6 / 50) * 50, bank(71, 9.8, 0.86, 0.46, ("green", 21)))]
        a, b = span(at[0] - 0.5, at[1] + 0.5)
        cut = (b - a) / 3
        roofs += [roof((round(a + cut * k, 2), round(a + cut * (k + 1), 2)), "pale", (69, 26.5), (80, 26), (95, 22.5), tint=("#d8cfae", "#b5524a")[(i * 3 + k) % 2]) for k in range(3)]
    return {
        "place": {"lat": 13.085541, "lon": 80.271665}, "stretch": {"along": 172, "by": 33}, "field": {"radius": 50, "rope": 0, "turn": -8, "pitch": [105, 68], "track": [84.39, 36.5]},
        "wall": {"radius": 97}, "steel": "#5c86a8", "mast": "#5c9ac0", "stands": stands, "roofs": roofs, "masts": [[72, -92, 48], [88, 78, 48], [-72, 92, 48], [-88, -78, 48]],
    }


def mumbai_football():
    # A horseshoe: from above there is no stand or roof at the north-west end.
    span = compass(150, 32, 43, 52)
    parts = (("N", "Lounge North", (0, 30), 999), ("L", "Lounge South", (31, 62), 999), ("E", "East Stand", (63, 95), 499), ("SE", "South-East Stand", (96, 126), 299), ("S1", "South Stand 1", (127, 150), 149),
             ("S2", "South Stand 2", (151, 176), 149), ("SW", "South-West Stand", (177, 205), 299), ("W1", "West Stand 1", (206, 240), 499), ("W2", "West Stand 2", (241, 276), 499))
    stands = [stand(code, name, span(*at), price, bank(46.5, 1.3, 0.85, 0.36, ("grey", 5), ("blue", 6))) for code, name, at, price in parts]
    return {
        "place": {"lat": 19.129100, "lon": 72.835450}, "stretch": {"along": 150, "by": 32}, "field": {"radius": 43, "rope": 0, "turn": -30, "pitch": [105, 68]},
        "wall": {"radius": 64}, "steel": "#3f5f92", "mast": "#c4c8ca", "stands": stands,
        "roofs": [roof(span(0, 276), "pale", (48, 11), (55, 10.6), (62, 9), tint="#8f8a82")], "masts": [[74, -42, 40], [70, 68, 40], [-12, 100, 40], [-66, -4, 40]],
    }


def delhi_football():
    span = compass(3, 34, 56, 90)
    parts = (("W1", "West Centre", (256, 290), 2000), ("W2", "West North", (291, 325), 800), ("W3", "West South", (221, 255), 800), ("N", "North Stand", (326, 400), 400), ("E1", "East Stand North", (41, 92), 500),
             ("E2", "East Stand South", (93, 145), 500), ("S", "South Stand", (146, 220), 400))
    stands = []
    for code, name, at, price in parts:
        stands += [stand(f"{code}L", f"{name} Lower", span(*at), price, bank(60, 1.6, 0.85, 0.32, ("blue", 12), ("red", 12))), stand(f"{code}U", f"{name} Upper", span(*at), round(price * 0.7 / 50) * 50, bank(82, 11.6, 0.9, 0.46, ("navy", 26)))]
    return {
        "place": {"lat": 28.582764, "lon": 77.234461}, "stretch": {"along": 3, "by": 34}, "field": {"radius": 56, "rope": 0, "turn": 3, "pitch": [105, 68], "track": [84.39, 36.5]},
        "wall": {"radius": 144}, "steel": "#d5d8d8", "mast": "#c5c9ca", "top": 46, "stands": stands,
        "roofs": [roof((3, 363), "fabric", (72, 36), (106, 43), (142, 25))], "masts": [],
    }


def kolkata_football():
    span = compass(4, 36, 52, 85)
    parts = {"A": ("West", (229, 319), 600), "B": ("North", (321, 407), 200), "C": ("East", (49, 139), 300), "D": ("South", (141, 227), 200)}
    stands = []
    for code, (side, at, price) in parts.items():
        first = bank(56, 1.4, 0.85, 0.3, ("blue", 20))
        if code == "A":
            stands += [stand("A1L", "A1 Left", span(275, at[1]), 700, first), stand("A1R", "A1 Right", span(at[0], 274), 700, bank(56, 1.4, 0.85, 0.3, ("blue", 20))),
                       stand("A2L", "A2 Left", span(292, at[1]), 500, bank(74, 9.4, 0.86, 0.38, ("blue", 19))), stand("AV", "A2 Pavilion", span(258, 291), 2500, bank(74, 9.4, 0.86, 0.38, ("red", 19))),
                       stand("A2R", "A2 Right", span(at[0], 257), 500, bank(74, 9.4, 0.86, 0.38, ("blue", 19)))]
        else:
            stands += [stand(f"{code}1", f"{code}1 {side}", span(*at), price, first), stand(f"{code}2", f"{code}2 {side}", span(*at), price + 50, bank(74, 9.4, 0.86, 0.38, ("blue", 19)))]
        stands.append(stand(f"{code}3", f"{code}3 {side}", span(*at), max(100, price - 100), bank(91.5, 19, 0.88, 0.48, ("blue", 19))))
    return {
        "place": {"lat": 22.569040, "lon": 88.409020}, "stretch": {"along": 4, "by": 36}, "field": {"radius": 52, "rope": 0, "turn": 4, "pitch": [105, 68], "track": [84.39, 36.5]},
        "wall": {"radius": 118}, "steel": "#c9c6bd", "mast": "#c5c9ca", "top": 41, "stands": stands,
        "roofs": [roof((4, 364), "concrete", (86, 37), (100, 37.4), (116, 32.5), tint="#cfcac0")], "masts": [],
    }


def delhi_racing():
    # Front corners of each stand, measured on satellite views, right to left as you face the track. x is east and z is south.
    per, parts = 5.5, [
        ("M", (92, 57), (-57, -354)), ("T1", (-83.8, -409.6), (-122.6, -513.6)), ("T3", (166, -780), (210, -652)), ("T4", (452, 225), (497, 430)), ("SE", (462, 492), (358, 435)),
        ("WS", (-292, 158), (-280, 55)), ("WN", (-279, 45), (-272, -14)), ("L", (-66, 48), (30, 105)), ("IN", (-67, 255), (-84, 445)),
        ("P1", (-233, 887), (-277, 887)), ("P2", (-281, 891), (-322, 885.5)), ("P3", (-324, 882.5), (-362.6, 865.7)), ("P4", (-363.2, 866.5), (-398.5, 840)), ("P5", (-399.7, 835.8), (-425, 803.5)), ("P6", (-426, 802), (-438, 762)),
    ]
    runs, slot, bearing = [], {}, 0
    for code, a, b in parts:
        slot[code] = (round(bearing, 3), round(bearing + math.dist(a, b) / per, 3))
        runs.append({"from": slot[code][0], "to": slot[code][1], "a": a, "b": b})
        bearing += math.dist(a, b) / per + 1.5
    assert bearing < 360
    one = lambda code, name, price, rows, *seats, panels=None: stand(code, name, slot[code], price, bank(100, 2.6, 0.85, 0.38, *seats or [("grey", rows)]), panels=panels)  # noqa: E731
    stands = [
        stand("ML", "Main Grandstand Lower", slot["M"], 9000, bank(100, 2.6, 0.85, 0.36, ("grey", 6), ("blue", 20)), panels=["blue", "blue", "grey"]),
        stand("MU", "Main Grandstand Upper", slot["M"], 15000, bank(124, 13.5, 0.85, 0.5, ("blue", 30)), panels=["blue", "blue", "grey"]),
        one("T1", "Turn 1 Stand", 7500, 31), one("T3", "Turn 3 Stand", 5000, 21), one("T4", "Turn 4 Stand", 4000, 18, panels=["grey", "sky", "grey"]), one("SE", "South-East Stand", 3500, 23, panels=["grey", "sky"]),
        one("WS", "West Stand South", 4500, 23), one("WN", "West Stand North", 4500, 23), one("L", "Last Corner Stand", 6000, 20, panels=["grey", "grey", "sky"]), one("IN", "Inner Stand", 3500, 20, panels=["sky", "grey"]),
        *(one(f"P{n}", f"Parabolica Stand {n}", 2500, 19) for n in range(1, 7)),
    ]
    over = lambda code, back: roof(slot[code], "fabric", (99, 11.5 + (back - 118) * 0.25), (back, 14 + (back - 118) * 0.45))  # noqa: E731
    return {
        "place": {"lat": 28.3493, "lon": 77.5345}, "field": {"radius": 99, "rope": 0, "turn": 0}, "wall": {"radius": 156}, "steel": "#d5d8d8", "top": 40, "blockWidth": 14.6,
        "circuit": {"per": per, "width": 13, "line": json.loads(Path(__file__).with_name("buddh.json").read_text()), "pits": {"at": [60, -204], "long": 385, "deep": 34, "along": -20}, "runs": runs},
        "stands": stands, "masts": [],
        "roofs": [roof(slot["M"], "pale", (111, 34), (130, 36), (152, 33), tint="#d8d5c8"), over("T1", 128.5), over("T3", 119.5), over("WS", 121.5), over("WN", 121.5), *(over(f"P{n}", 118) for n in range(1, 7))],
    }


GROUNDS = {
    "delhi-racing": delhi_racing,
    "hyderabad-cricket": hyderabad_cricket, "chennai-cricket": chennai_cricket, "mumbai-cricket": mumbai_cricket, "delhi-cricket": delhi_cricket, "kolkata-cricket": kolkata_cricket, "kochi-cricket": lambda: kochi("cricket"),
    "bengaluru-football": bengaluru_football, "hyderabad-football": hyderabad_football, "chennai-football": chennai_football, "mumbai-football": mumbai_football, "delhi-football": delhi_football,
    "kolkata-football": kolkata_football, "kochi-football": lambda: kochi("football"),
}

if __name__ == "__main__":
    import catalogue
    for name, draw in GROUNDS.items():
        made = draw()
        city, sport = name.split("-")
        title = next(v[2] for v in catalogue.VENUES if (v[1], v[5]) == (city, sport))
        s = {"id": name, "name": title, "sport": sport, "seatWidth": 0.5, "aisle": 1.2, "blockWidth": 15, **made}
        catalogue.STADIUMS[name] = s
        s["seats"] = sum(1 for _ in catalogue.stadium_seats(name))
        # One stand or roof to a line keeps changes readable.
        body = ",\n".join(f' {json.dumps(k)}: ' + ("[\n  " + ",\n  ".join(json.dumps(x) for x in v) + "\n ]" if k in ("stands", "roofs") and v else json.dumps(v)) for k, v in s.items())
        (VENUES / f"{name}.json").write_text("{\n" + body + "\n}\n")
        print(f"{name:20} {s['seats']:6} seats in {len(s['stands'])} stands")
