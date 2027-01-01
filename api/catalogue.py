"""The listings: real cities, cinemas, grounds and teams, with made-up fixtures, showtimes and prices, a week at a time."""
import hashlib
import json
import math
import re
import unicodedata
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

# Real cinemas, by city: name and part of town. From OpenStreetMap, © its contributors, ODbL.
CINEMAS = {
    "bengaluru": (
        ("Urvashi", "Lalbagh Road"), ("PVR Orion Mall", "Rajajinagar"), ("INOX Garuda Mall", "Magrath Road"), ("PVR Director's Cut", "Brigade Road"),
        ("Navarang", "Rajajinagar"), ("INOX Lido", "Ulsoor"), ("PVR Nexus", "Koramangala"), ("Cinépolis Royal Meenakshi Mall", "Bannerghatta Road"),
        ("PVR Phoenix Marketcity", "Mahadevapura"), ("INOX Mantri Square", "Malleshwaram"), ("Veeresh", "Magadi Road"),
    ),
    "hyderabad": (
        ("Prasads", "Necklace Road"), ("AMB Cinemas", "Gachibowli"), ("AAA Cinemas", "Ameerpet"), ("Sandhya 70mm", "RTC X Roads"),
        ("Sudarshan 35mm", "RTC X Roads"), ("Devi 70mm", "RTC X Roads"), ("PVR Nexus Mall", "Kukatpally"), ("INOX GVK One", "Banjara Hills"),
        ("Cinépolis Mantra Mall", "Attapur"), ("BR Hitech", "Madhapur"), ("Tivoli", "Secunderabad"),
    ),
    "chennai": (
        ("Sathyam", "Royapettah"), ("Escape", "Royapettah"), ("AGS Cinemas", "T Nagar"), ("Devi Cineplex", "Anna Salai"), ("Casino", "Anna Salai"),
        ("Kamala", "Vadapalani"), ("Palazzo", "Vadapalani"), ("Rohini Silver Screens", "Koyambedu"), ("PVR VR Mall", "Anna Nagar"),
        ("Vetri", "Chromepet"), ("Kasi", "Ashok Nagar"),
    ),
    "mumbai": (
        ("Regal", "Colaba"), ("Eros", "Churchgate"), ("Metro INOX", "Marine Lines"), ("Liberty", "Marine Lines"),
        ("Maratha Mandir", "Mumbai Central"), ("Plaza", "Dadar"), ("Gaiety Galaxy", "Bandra West"), ("Maison PVR", "Bandra Kurla Complex"),
        ("PVR Juhu", "Juhu"), ("Miraj IMAX", "Wadala"), ("PVR ECX", "Andheri West"),
    ),
    "delhi": (
        ("PVR Plaza", "Connaught Place"), ("Odeon", "Connaught Place"), ("PVR Rivoli", "Connaught Place"), ("Delite", "Daryaganj"),
        ("PVR Priya", "Vasant Vihar"), ("PVR Director's Cut", "Vasant Kunj"), ("PVR Saket", "Saket"), ("Liberty", "Karol Bagh"),
        ("Wave", "Rajouri Garden"), ("PVR Superplex", "Mall of India, Noida"), ("M2K", "Pitampura"),
    ),
    "kolkata": (
        ("Priya", "Rashbehari"), ("Navina", "Tollygunge"), ("Nandan", "Rabindra Sadan"), ("INOX South City", "Jadavpur"),
        ("INOX Quest", "Park Circus"), ("PVR Mani Square", "EM Bypass"), ("Star Theatre", "Hatibagan"), ("Prachi", "Sealdah"),
        ("Hind INOX", "Ganesh Chandra Avenue"), ("Menoka", "Southern Avenue"), ("Basusree", "Hazra"),
    ),
    "kochi": (
        ("PVR Lulu Mall", "Edappally"), ("PVR Forum Mall", "Maradu"), ("Cinépolis Centre Square", "MG Road"), ("Shenoys", "MG Road"),
        ("Kavitha", "MG Road"), ("Padma", "MG Road"), ("Saritha Savitha Sangeetha", "Banerji Road"), ("Vanitha Vineetha", "Edappally"),
        ("Sridar", "Shanmugham Road"), ("Q Cinemas", "Vyttila"),
    ),
}

# Few cinemas publish a seating plan, so we drew three halls and match them by type: a small one for luxury screens,
# a large one for single screens and giant screens, and the middle one for everybody else.
SMALL = {"PVR Director's Cut", "Maison PVR"}
LARGE = {"Urvashi", "Navarang", "Veeresh", "Prasads", "Sandhya 70mm", "Sudarshan 35mm", "Devi 70mm", "Casino", "Kasi", "Regal", "Eros", "Liberty", "Maratha Mandir",
         "Plaza", "Miraj IMAX", "Delite", "PVR Priya", "PVR Superplex", "Priya", "Navina", "Prachi", "Menoka", "Basusree", "Kavitha", "Padma"}
CINEMA_HALLS = ("cinema", "cinema_small", "cinema_large")

# Real grounds: city, kind, name, part of town. Each has its own 3D model, named after the city and the kind.
GROUNDS = [
    ("bengaluru", "cricket", "M. Chinnaswamy Stadium", "Cubbon Park"),
    ("bengaluru", "football", "Sree Kanteerava Stadium", "Kasturba Road"),
    ("hyderabad", "cricket", "Rajiv Gandhi International Cricket Stadium", "Uppal"),
    ("hyderabad", "football", "G. M. C. Balayogi Athletic Stadium", "Gachibowli"),
    ("chennai", "cricket", "M. A. Chidambaram Stadium", "Chepauk"),
    ("chennai", "football", "Jawaharlal Nehru Stadium", "Periamet"),
    ("mumbai", "cricket", "Wankhede Stadium", "Churchgate"),
    ("mumbai", "football", "Mumbai Football Arena", "Andheri West"),
    ("delhi", "cricket", "Arun Jaitley Stadium", "Feroz Shah Kotla"),
    ("delhi", "football", "Jawaharlal Nehru Stadium", "Pragati Vihar"),
    ("delhi", "racing", "Buddh International Circuit", "Greater Noida"),
    ("kolkata", "cricket", "Eden Gardens", "Maidan"),
    ("kolkata", "football", "Salt Lake Stadium", "Bidhannagar"),
    ("kochi", "cricket", "Jawaharlal Nehru Stadium", "Kaloor"),
    ("kochi", "football", "Jawaharlal Nehru Stadium", "Kaloor"),
]


def slug(*words: str) -> str:
    plain = unicodedata.normalize("NFKD", " ".join(words)).encode("ascii", "ignore").decode().lower()
    return "-".join(re.findall(r"[a-z0-9]+", plain.replace("'", "")))


# slug, city, name, local name, area, kind, 3D model
VENUES = [(slug(name, area, city), city, name, None, area, "cinema", "cinema_small" if name in SMALL else "cinema_large" if name in LARGE else "cinema") for city, halls in CINEMAS.items() for name, area in halls]
VENUES += [(f"{city}-{kind}", city, name, None, area, kind, None) for city, kind, name, area in GROUNDS]

# slug, title, local title, language, certificate, minutes, genre, about
FILMS = [
    ("salt-coast", "The Salt Coast", "ಉಪ್ಪಿನ ತೀರ", "Kannada", "U/A 13+", 134, "Drama", "A fisherman takes one last boat out to find the brother he stopped speaking to."),
    ("filter-coffee", "Filter Coffee", "ஃபில்டர் காபி", "Tamil", "U", 118, "Comedy", "Two rival coffee shops share a wall, a landlord and, soon, a wedding."),
    ("carrom", "Carrom", "कैरम", "Hindi", "U/A 7+", 127, "Sport", "A night watchman has one month to win the club title his father lost."),
    ("kode", "Kode", "ಕೊಡೆ", "Kannada", "U/A 16+", 141, "Thriller", "Forty people saw the yellow umbrella. Nobody saw who carried it."),
    ("kite-season", "Kite Season", "గాలిపటం", "Telugu", "U", 109, "Family", "Three children, one rooftop and a string that must not be cut."),
]

# city: the cricket side and the football club that play there. The fixtures between them are ours.
TEAMS = {
    "bengaluru": ("Royal Challengers Bengaluru", "Bengaluru FC"),
    "hyderabad": ("Sunrisers Hyderabad", "Sreenidi Deccan FC"),
    "chennai": ("Chennai Super Kings", "Chennaiyin FC"),
    "mumbai": ("Mumbai Indians", "Mumbai City FC"),
    "delhi": ("Delhi Capitals", "Sporting Club Delhi"),
    "kolkata": ("Kolkata Knight Riders", "Mohun Bagan Super Giant"),
    "kochi": ("Kochi Blue Tigers", "Kerala Blasters FC"),
}


def fixtures():
    """Everyone hosts everyone once, a round a week, and nobody plays twice in a day.

    slug, kind, title, about, ground, days ahead, time, price
    """
    cities = list(TEAMS)
    for at, (kind, about, times, price) in enumerate((("cricket", "Twenty20. An invented fixture.", (time(19, 30), time(15, 30)), 500), ("football", "An invented fixture.", (time(19, 0), time(17, 30)), 300))):
        for h, home in enumerate(cities):
            for week in range(1, len(cities)):
                away = cities[(h + week) % len(cities)]
                yield (f"{kind}-{home}-{away}", kind, f"{TEAMS[home][at]} v {TEAMS[away][at]}", about, f"{home}-{kind}",
                       7 * week + 1 + (2 * h + week) % 7, times[(h + week) % 2], price + 50 * (h % 5))
    # A race weekend: the first Saturday and Sunday from then.
    yield ("racing-delhi-qualifying", "racing", "Indian Grand Prix: Qualifying", "Formula 1. An invented weekend: the last real one here was in 2013.", "delhi-racing", 10, time(14, 0), 1500)
    yield ("racing-delhi-race", "racing", "Indian Grand Prix: The Race", "Formula 1, 60 laps. An invented weekend: the last real one here was in 2013.", "delhi-racing", 10, time(15, 0), 1500)


MATCHES = list(fixtures())


def match_day(slug: str, ahead: int, today: date) -> date:
    day = today + timedelta(days=ahead)
    if not slug.startswith("racing-"):
        return day
    saturday = day + timedelta(days=(5 - day.weekday()) % 7)
    return saturday + timedelta(days=slug.endswith("-race"))


SLOTS = [time(10, 15), time(13, 30), time(16, 45), time(19, 30), time(22, 30)]
# Screens in a cinema start five minutes apart, and the last one still begins before midnight.
SCREENS, GAP = 18, timedelta(minutes=5)

# The halls the web app draws. In the container they sit beside this file.
HALLS = next(p for p in (Path(__file__).with_name("venues"), Path(__file__).parents[1] / "web/venues") if p.is_dir())



# Grounds with a 3D model. The file is named after the city and the sport.
STADIUMS = {p.stem: json.loads(p.read_text()) for p in sorted(HALLS.glob("*-*.json"))}


def walk(s: dict, bearing: float, r: float) -> float:
    """Metres along a row at distance r, from the end of the ground round to an angle. The same sum as walk in web/lib/stadium.ts."""
    if track := s.get("circuit"):
        return track["per"] * bearing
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
    """Safe to run again. Names follow this file; anything already booked stays as it was."""
    cur = db.cursor()
    cur.executemany("INSERT INTO cities VALUES (%s, %s, %s, %s, %s) ON CONFLICT DO NOTHING", [(*c, i) for i, c in enumerate(CITIES)])
    # A show somebody has booked stays in the hall they chose their seats in.
    cur.executemany("""UPDATE shows s SET model = v.model FROM venues v WHERE v.slug = s.venue AND v.slug = %s AND v.model <> %s AND s.model IS NULL
                       AND EXISTS (SELECT 1 FROM orders WHERE show_id = s.id)""", [(v[0], v[6]) for v in VENUES if v[6]])
    cur.executemany("INSERT INTO venues VALUES (%s, %s, %s, %s, %s, %s, %s) ON CONFLICT (slug) DO UPDATE SET name = excluded.name, model = excluded.model, area = excluded.area",
                    [(*v[:6], v[6] or (f"{v[1]}-{v[5]}" if f"{v[1]}-{v[5]}" in STADIUMS else None)) for v in VENUES])
    cur.executemany(
        "INSERT INTO events (slug, title, local_title, language, certificate, minutes, genre, about, kind) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'movie') ON CONFLICT DO NOTHING", FILMS)
    cur.executemany("INSERT INTO events (slug, kind, title, about) VALUES (%s, %s, %s, %s) ON CONFLICT (slug) DO UPDATE SET title = excluded.title, about = excluded.about", [m[:4] for m in MATCHES])
    # Venues we no longer list: a ground's matches move to the one that replaced it, and a cinema's shows go unless somebody booked one.
    gone = {"known": [v[0] for v in VENUES]}
    cur.execute("UPDATE shows s SET venue = v.city || '-' || v.kind FROM venues v WHERE v.slug = s.venue AND v.kind <> 'cinema' AND v.slug <> ALL(%(known)s)", gone)
    cur.execute("DELETE FROM shows s USING venues v WHERE v.slug = s.venue AND v.slug <> ALL(%(known)s) AND NOT EXISTS (SELECT 1 FROM orders WHERE show_id = s.id)", gone)
    cur.execute("DELETE FROM venues v WHERE v.slug <> ALL(%(known)s) AND NOT EXISTS (SELECT 1 FROM shows WHERE venue = v.slug)", gone)
    # Half a million seats take seconds to load, so only do it when a ground, or the way seats are named, has changed.
    drawing = "".join([json.dumps(STADIUMS), *((HALLS / f"{m}.json").read_text() for m in CINEMA_HALLS), Path(__file__).read_text()])
    mark = hashlib.sha256(drawing.encode()).hexdigest()
    if cur.execute("SELECT obj_description('seats'::regclass) AS mark").fetchone()["mark"] == mark:
        return
    cur.execute("CREATE TEMP TABLE drawn (LIKE seats) ON COMMIT DROP")
    with cur.copy("COPY drawn FROM STDIN") as copy:
        for seat in chain(*map(hall_seats, CINEMA_HALLS), *map(stadium_seats, STADIUMS)):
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
    # Over for a day, and nobody ever tried to book it. About 2,500 a day, which would fill a free database in the end.
    db.execute("DELETE FROM shows s WHERE starts_at < now() - interval '1 day' AND NOT EXISTS (SELECT 1 FROM orders WHERE show_id = s.id)")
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
            deck = [slug for slug, _ in films if slug not in on] + ([] if on else list(lead) * len(cinemas))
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
            (slug, venue, datetime.combine(match_day(slug, ahead, today), at, IST), price,
             datetime.combine(today + timedelta(days=max(2, ahead - 5)), time(10, 0), IST), slug))
    # Seats open as soon as the venue can be drawn, and the listing shows its real cheapest price.
    cur.execute("""UPDATE shows s SET on_sale_at = NULL, price_from = p.price FROM venues v, (SELECT model, min(price) AS price FROM seats GROUP BY model) p
                   WHERE v.slug = s.venue AND p.model = coalesce(s.model, v.model) AND (s.on_sale_at, s.price_from) IS DISTINCT FROM (NULL, p.price)""")
