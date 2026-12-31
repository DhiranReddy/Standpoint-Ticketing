"""The fictional listings: cities, venues, films, matches, and a rolling week of shows."""
import hashlib
import json
import math
from datetime import date, datetime, time, timedelta
from itertools import chain
from pathlib import Path
from random import Random
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")
DAYS = 7

CITIES = [
    ("bengaluru", "Bengaluru", "ಬೆಂಗಳೂರು", "kn"),
    ("hyderabad", "Hyderabad", "హైదరాబాద్", "te"),
    ("chennai", "Chennai", "சென்னை", "ta"),
    ("mumbai", "Mumbai", "मुंबई", "mr"),
    ("delhi", "Delhi", "दिल्ली", "hi"),
    ("kolkata", "Kolkata", "কলকাতা", "bn"),
    ("kochi", "Kochi", "കൊച്ചി", "ml"),
]

# Films in these languages come first in each city and get more shows.
LOCAL = {
    "bengaluru": {"Kannada"}, "hyderabad": {"Telugu"}, "chennai": {"Tamil"}, "mumbai": {"Marathi", "Hindi"},
    "delhi": {"Hindi", "Punjabi"}, "kolkata": {"Bengali"}, "kochi": {"Malayalam"},
}

# slug, city, name, local name, area, kind, 3D model
VENUES = [
    ("kaveri-talkies", "bengaluru", "Kaveri Talkies", "ಕಾವೇರಿ ಟಾಕೀಸ್", "Malleshwaram", "cinema", "cinema"),
    ("sampige-cinema", "bengaluru", "Sampige Cinema", None, "Jayanagar", "cinema", "cinema"),
    ("lakeside-screens", "bengaluru", "Lakeside Screens", None, "Whitefield", "cinema", "cinema"),
    ("garden-city-oval", "bengaluru", "Garden City Oval", None, "Central Bengaluru", "cricket", None),
    ("ulsoor-arena", "bengaluru", "Ulsoor Arena", None, "Kasturba Road", "football", None),
    ("musi-talkies", "hyderabad", "Musi Talkies", None, "Himayatnagar", "cinema", "cinema"),
    ("banjara-screens", "hyderabad", "Banjara Screens", None, "Banjara Hills", "cinema", "cinema"),
    ("deccan-oval", "hyderabad", "Deccan Oval", None, "Uppal", "cricket", None),
    ("marina-talkies", "chennai", "Marina Talkies", None, "Triplicane", "cinema", "cinema"),
    ("adyar-screens", "chennai", "Adyar Screens", None, "Adyar", "cinema", "cinema"),
    ("coromandel-oval", "chennai", "Coromandel Oval", None, "Triplicane", "cricket", None),
    ("harbour-talkies", "mumbai", "Harbour Talkies", None, "Fort", "cinema", "cinema"),
    ("bandra-screens", "mumbai", "Seaface Screens", None, "Bandra West", "cinema", "cinema"),
    ("western-oval", "mumbai", "Western Oval", None, "Churchgate", "cricket", None),
    ("jamun-talkies", "delhi", "Jamun Talkies", None, "Karol Bagh", "cinema", "cinema"),
    ("southside-screens", "delhi", "Southside Screens", None, "Saket", "cinema", "cinema"),
    ("yamuna-oval", "delhi", "Yamuna Oval", None, "Daryaganj", "cricket", None),
    ("hooghly-talkies", "kolkata", "Hooghly Talkies", None, "Shyambazar", "cinema", "cinema"),
    ("lakeview-screens", "kolkata", "Lakeview Screens", None, "Ballygunge", "cinema", "cinema"),
    ("maidan-oval", "kolkata", "Maidan Oval", None, "Maidan", "cricket", None),
    ("bidhan-ground", "kolkata", "Bidhan Ground", None, "Salt Lake", "football", None),
    ("backwater-talkies", "kochi", "Backwater Talkies", None, "Fort Kochi", "cinema", "cinema"),
    ("palarivattom-screens", "kochi", "Palm Screens", None, "Palarivattom", "cinema", "cinema"),
    ("golconda-screens", "hyderabad", "Golconda Screens", None, "Gachibowli", "cinema", "cinema"),
    ("musi-ground", "hyderabad", "Musi Ground", None, "Gachibowli", "football", None),
    ("kapali-talkies", "chennai", "Kapali Talkies", None, "Mylapore", "cinema", "cinema"),
    ("kotturpuram-ground", "chennai", "Kotturpuram Ground", None, "Periamet", "football", None),
    ("lakefront-screens", "mumbai", "Lakefront Screens", None, "Powai", "cinema", "cinema"),
    ("seaface-ground", "mumbai", "Seaface Ground", None, "Andheri West", "football", None),
    ("papankala-screens", "delhi", "Papankala Screens", None, "Dwarka", "cinema", "cinema"),
    ("yamuna-ground", "delhi", "Yamuna Ground", None, "Pragati Vihar", "football", None),
    ("bridge-talkies", "kolkata", "Bridge Talkies", None, "Howrah", "cinema", "cinema"),
    ("marine-screens", "kochi", "Marine Screens", None, "Marine Drive", "cinema", "cinema"),
    ("periyar-oval", "kochi", "Periyar Oval", None, "Kaloor", "cricket", None),
    ("vembanad-ground", "kochi", "Vembanad Ground", None, "Kaloor", "football", None),
]

# slug, title, local title, language, certificate, minutes, genre, about
FILMS = [
    ("salt-coast", "The Salt Coast", "ಉಪ್ಪಿನ ತೀರ", "Kannada", "U/A 13+", 134, "Drama", "A fisherman takes one last boat out to find the brother he stopped speaking to."),
    ("filter-coffee", "Filter Coffee", "ஃபில்டர் காபி", "Tamil", "U", 118, "Comedy", "Two rival coffee shops share a wall, a landlord and, soon, a wedding."),
    ("carrom", "Carrom", "कैरम", "Hindi", "U/A 7+", 127, "Sport", "A night watchman has one month to win the club title his father lost."),
    ("kode", "Kode", "ಕೊಡೆ", "Kannada", "U/A 16+", 141, "Thriller", "Forty people saw the yellow umbrella. Nobody saw who carried it."),
    ("kite-season", "Kite Season", "గాలిపటం", "Telugu", "U", 109, "Family", "Three children, one rooftop and a string that must not be cut."),
]

# city: cricket team and ground, football team and ground
TEAMS = {
    "bengaluru": ("Bengaluru Herons", "garden-city-oval", "Ulsoor United", "ulsoor-arena"),
    "hyderabad": ("Hyderabad Pearls", "deccan-oval", "Musi Rovers", "musi-ground"),
    "chennai": ("Chennai Tides", "coromandel-oval", "Coromandel Albion", "kotturpuram-ground"),
    "mumbai": ("Mumbai Harbour", "western-oval", "Seaface Athletic", "seaface-ground"),
    "delhi": ("Delhi Rooks", "yamuna-oval", "Yamuna Wanderers", "yamuna-ground"),
    "kolkata": ("Kolkata Lanterns", "maidan-oval", "Maidan Athletic", "bidhan-ground"),
    "kochi": ("Kochi Monsoon", "periyar-oval", "Kochi Mariners", "vembanad-ground"),
}


def fixtures():
    """Everyone hosts everyone once, a round a week, and nobody plays twice in a day.

    slug, kind, title, about, ground, days ahead, time, price
    """
    cities = list(TEAMS)
    for kind, cup, at, times, price in (("cricket", "Southern Twenty20 Cup", 0, (time(19, 30), time(15, 30)), 500), ("football", "Coastal League", 2, (time(19, 0), time(17, 30)), 300)):
        for h, home in enumerate(cities):
            for week in range(1, len(cities)):
                away = cities[(h + week) % len(cities)]
                yield (f"{kind}-{home}-{away}", kind, f"{TEAMS[home][at]} v {TEAMS[away][at]}", cup, TEAMS[home][at + 1],
                       7 * week + 1 + (2 * h + week) % 7, times[(h + week) % 2], price + 50 * (h % 5))


MATCHES = list(fixtures())

SLOTS = [time(10, 15), time(13, 30), time(16, 45), time(19, 30), time(22, 30)]
# Screens in a cinema start five minutes apart, and the last one still begins before midnight.
SCREENS, GAP = 18, timedelta(minutes=5)

# The halls the web app draws. In the container they sit beside this file.
HALLS = next(p for p in (Path(__file__).with_name("venues"), Path(__file__).parents[1] / "web/venues") if p.is_dir())



# Grounds with a 3D model. The file is named after the city and the sport.
STADIUMS = {p.stem: json.loads(p.read_text()) for p in sorted(HALLS.glob("*-*.json"))}


def walk(s: dict, bearing: float, r: float) -> float:
    """Metres along a row at distance r, from the end of the ground round to an angle. The same sum as walk in web/lib/stadium.ts."""
    if not (long := s.get("stretch")):
        return math.pi / 180 * r * bearing
    edge, arc, by = math.pi / 2 * s["field"]["radius"], math.pi / 2 * r, long["by"]
    bend = 90 * edge / (edge + by)
    q, f = divmod(bearing - long["along"], 90)
    part = lambda f: f / bend * arc if f < bend else arc + (f - bend) * by / (90 - bend)  # noqa: E731
    return (q + 1) * (arc + by) - part(90 - f) if q % 2 else q * (arc + by) + part(f)


def stadium_seats(model: str):
    """The same seat names as buildStadium in web/lib/stadium.ts. Tests on both sides check the total in the config."""
    s = STADIUMS[model]
    for stand in s["stands"]:
        blocks = max(1, math.floor((walk(s, stand["to"], stand["banks"][0]["r"]) - walk(s, stand["from"], stand["banks"][0]["r"])) / s["blockWidth"] + 0.5))
        wide = (stand["to"] - stand["from"]) / blocks
        for b in range(blocks):
            row = 0
            for bank in stand["banks"]:
                for i in range(sum(n for _, n in bank["seats"])):
                    r, start = bank["r"] + i * bank["pitch"], stand["from"] + wide * b
                    count = math.floor((walk(s, start + wide, r) - walk(s, start, r) - s["aisle"]) / s["seatWidth"] + 1e-9)
                    letter = ("" if row < 26 else "A") + chr(65 + row % 26)
                    for n in range(1, count + 1):
                        yield model, f"{stand['code']}-{b + 1}-{letter}{n}", stand["name"], stand["price"]
                    row += 1


def hall_seats(model: str):
    """The same seat names as buildSeats in web/lib/venue.ts."""
    for s in json.loads((HALLS / f"{model}.json").read_text())["sections"]:
        for row in s["rows"]:
            for n in range(1, sum(s["blocks"]) + 1):
                yield model, f"{row}{n}", s["name"], s["price"]


def seed(db):
    """Safe to run again: existing rows are left alone."""
    cur = db.cursor()
    cur.executemany("INSERT INTO cities VALUES (%s, %s, %s, %s, %s) ON CONFLICT DO NOTHING", [(*c, i) for i, c in enumerate(CITIES)])
    cur.executemany("INSERT INTO venues VALUES (%s, %s, %s, %s, %s, %s, %s) ON CONFLICT (slug) DO UPDATE SET model = excluded.model, area = excluded.area",
                    [(*v[:6], v[6] or (f"{v[1]}-{v[5]}" if f"{v[1]}-{v[5]}" in STADIUMS else None)) for v in VENUES])
    cur.executemany(
        "INSERT INTO events (slug, title, local_title, language, certificate, minutes, genre, about, kind) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'movie') ON CONFLICT DO NOTHING", FILMS)
    cur.executemany("INSERT INTO events (slug, kind, title, about) VALUES (%s, %s, %s, %s) ON CONFLICT DO NOTHING", [m[:4] for m in MATCHES])
    # Half a million seats take seconds to load, so only do it when a ground, or the way seats are named, has changed.
    drawing = "".join([json.dumps(STADIUMS), (HALLS / "cinema.json").read_text(), Path(__file__).read_text()])
    mark = hashlib.sha256(drawing.encode()).hexdigest()
    if cur.execute("SELECT obj_description('seats'::regclass) AS mark").fetchone()["mark"] == mark:
        return
    cur.execute("CREATE TEMP TABLE drawn (LIKE seats) ON COMMIT DROP")
    with cur.copy("COPY drawn FROM STDIN") as copy:
        for seat in chain(hall_seats("cinema"), *map(stadium_seats, STADIUMS)):
            copy.write_row(seat)
    cur.execute("""INSERT INTO seats SELECT * FROM drawn ON CONFLICT (model, seat) DO UPDATE SET section = excluded.section, price = excluded.price
                   WHERE (seats.section, seats.price) IS DISTINCT FROM (excluded.section, excluded.price)""")
    # A redrawn ground may have fewer seats. Tickets already sold keep their names.
    cur.execute("DELETE FROM seats s WHERE NOT EXISTS (SELECT 1 FROM drawn d WHERE d.model = s.model AND d.seat = s.seat)")
    cur.execute(f"COMMENT ON TABLE seats IS '{mark}'")


def add_shows(db, today: date, real: list[tuple[str, str]] = ()):
    """Fills in the coming week: every film at least once a day in every city, and the popular and local ones more.

    `real` is (slug, language), most popular first. Shows already listed never change, except that real films
    clear out made-up ones nobody has booked. A film that joins later gets a show on each day already filled.
    """
    films = list(real) or [(f[0], f[3]) for f in FILMS]
    if real:
        db.execute("""DELETE FROM shows s USING events e WHERE e.slug = s.event AND e.kind = 'movie' AND e.slug NOT LIKE 'tmdb-%' AND s.starts_at > now()
                      AND NOT EXISTS (SELECT 1 FROM orders WHERE show_id = s.id)""")
    playing: dict[tuple, set] = {}
    used = set()
    for r in db.execute("""SELECT s.event, s.venue, s.starts_at, v.city, (s.starts_at AT TIME ZONE 'Asia/Kolkata')::date AS day
                           FROM shows s JOIN venues v ON v.slug = s.venue WHERE v.kind = 'cinema' AND s.starts_at > now()"""):
        playing.setdefault((r["city"], r["day"]), set()).add(r["event"])
        used.add((r["venue"], r["starts_at"]))
    now = datetime.now(IST)
    rows = []
    for city, local in LOCAL.items():
        cinemas = [v[0] for v in VENUES if v[1] == city and v[5] == "cinema"]
        lead = dict.fromkeys([slug for slug, language in films if language in local][:12] + [slug for slug, _ in films[:8]])
        for day in (today + timedelta(days=d) for d in range(DAYS)):
            on = playing.get((city, day), set())
            # Extra shows go last, so they are what's dropped if a day is full.
            deck = [slug for slug, _ in films if slug not in on] + ([] if on else list(lead) * 3)
            free = [(venue, at) for screen in range(SCREENS) for venue in cinemas for slot in SLOTS
                    if (at := datetime.combine(day, slot, IST) + screen * GAP) > now and (venue, at) not in used][:len(deck)]
            deck = deck[:len(free)]
            Random(f"{city} {day}").shuffle(deck)
            rows += [(slug, venue, at, "2D", 180) for slug, (venue, at) in zip(deck, free)]
    cur = db.cursor()
    cur.executemany("INSERT INTO shows (event, venue, starts_at, format, price_from) VALUES (%s, %s, %s, %s, %s) ON CONFLICT DO NOTHING", rows)
    # A fixture is listed once, and again only after it has been played.
    for slug, _, _, _, venue, ahead, at, price in MATCHES:
        cur.execute(
            """INSERT INTO shows (event, venue, starts_at, format, price_from, on_sale_at)
               SELECT %s, %s, %s, 'Match', %s, %s
               WHERE NOT EXISTS (SELECT 1 FROM shows WHERE event = %s AND starts_at > now())
               ON CONFLICT DO NOTHING""",
            (slug, venue, datetime.combine(today + timedelta(days=ahead), at, IST), price,
             datetime.combine(today + timedelta(days=max(2, ahead - 5)), time(10, 0), IST), slug))
    # Seats open as soon as the ground can be drawn, and the listing shows its real cheapest price.
    cur.execute("""UPDATE shows s SET on_sale_at = NULL, price_from = p.price FROM venues v JOIN (SELECT model, min(price) AS price FROM seats GROUP BY model) p USING (model)
                   WHERE v.slug = s.venue AND v.kind <> 'cinema' AND (s.on_sale_at, s.price_from) IS DISTINCT FROM (NULL, p.price)""")
