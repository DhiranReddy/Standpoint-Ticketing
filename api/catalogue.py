"""The fictional listings: cities, venues, films, matches, and a rolling week of shows."""
import json
from datetime import date, datetime, time, timedelta
from pathlib import Path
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

# slug, city, name, local name, area, kind, 3D model
VENUES = [
    ("kaveri-talkies", "bengaluru", "Kaveri Talkies", "ಕಾವೇರಿ ಟಾಕೀಸ್", "Malleshwaram", "cinema", "cinema"),
    ("sampige-cinema", "bengaluru", "Sampige Cinema", None, "Jayanagar", "cinema", "cinema"),
    ("lakeside-screens", "bengaluru", "Lakeside Screens", None, "Whitefield", "cinema", "cinema"),
    ("garden-city-oval", "bengaluru", "Garden City Oval", None, "Central Bengaluru", "cricket", None),
    ("ulsoor-arena", "bengaluru", "Ulsoor Arena", None, "Ulsoor", "football", None),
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

# slug, kind, title, about
MATCHES = [
    ("cricket-bengaluru-chennai", "cricket", "Bengaluru Herons v Chennai Tides", "Southern Twenty20 Cup", "garden-city-oval", 9, time(19, 30), 600),
    ("cricket-bengaluru-mumbai", "cricket", "Bengaluru Herons v Mumbai Harbour", "Southern Twenty20 Cup", "garden-city-oval", 16, time(15, 30), 750),
    ("cricket-hyderabad-delhi", "cricket", "Hyderabad Pearls v Delhi Rooks", "Southern Twenty20 Cup", "deccan-oval", 11, time(19, 30), 500),
    ("cricket-chennai-hyderabad", "cricket", "Chennai Tides v Hyderabad Pearls", "Southern Twenty20 Cup", "coromandel-oval", 14, time(19, 30), 600),
    ("cricket-mumbai-kolkata", "cricket", "Mumbai Harbour v Kolkata Lanterns", "Southern Twenty20 Cup", "western-oval", 10, time(19, 30), 800),
    ("cricket-delhi-bengaluru", "cricket", "Delhi Rooks v Bengaluru Herons", "Southern Twenty20 Cup", "yamuna-oval", 12, time(15, 30), 650),
    ("cricket-kolkata-delhi", "cricket", "Kolkata Lanterns v Delhi Rooks", "Southern Twenty20 Cup", "maidan-oval", 15, time(19, 30), 550),
    ("football-bengaluru-kochi", "football", "Ulsoor United v Kochi Mariners", "Coastal League", "ulsoor-arena", 8, time(19, 0), 300),
    ("football-kolkata-bengaluru", "football", "Maidan Athletic v Ulsoor United", "Coastal League", "bidhan-ground", 13, time(17, 30), 350),
    ("football-kochi-kolkata", "football", "Kochi Mariners v Maidan Athletic", "Coastal League", "vembanad-ground", 11, time(19, 0), 300),
]

# The halls the web app draws. In the container they sit beside this file.
HALLS = next(p for p in (Path(__file__).with_name("venues"), Path(__file__).parents[1] / "web/venues") if p.is_dir())

SLOTS = [time(10, 15), time(13, 30), time(16, 45), time(19, 30), time(22, 30)]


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
    cur.executemany("INSERT INTO venues VALUES (%s, %s, %s, %s, %s, %s, %s) ON CONFLICT DO NOTHING", VENUES)
    cur.executemany(
        "INSERT INTO events (slug, title, local_title, language, certificate, minutes, genre, about, kind) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'movie') ON CONFLICT DO NOTHING", FILMS)
    cur.executemany("INSERT INTO events (slug, kind, title, about) VALUES (%s, %s, %s, %s) ON CONFLICT DO NOTHING", [m[:4] for m in MATCHES])
    cur.executemany("INSERT INTO seats VALUES (%s, %s, %s, %s) ON CONFLICT (model, seat) DO UPDATE SET section = excluded.section, price = excluded.price", list(hall_seats("cinema")))


def add_shows(db, today: date, real: list[str] = ()):
    """Fills in the coming week, with the real films if there are any.

    Shows already listed stay as they are, except that a real film replaces a made-up one nobody has booked.
    """
    films = real or [f[0] for f in FILMS]
    cinemas = [v[0] for v in VENUES if v[5] == "cinema"]
    rows = []
    for d in range(DAYS):
        day = today + timedelta(days=d)
        for v, venue in enumerate(cinemas):
            for screen in (0, 1):
                for i, slot in enumerate(SLOTS):
                    if (i + screen + v) % 4 == 3:
                        continue
                    film = films[(i * 2 + screen * 2 + v + day.toordinal()) % len(films)]
                    at = datetime.combine(day, slot, IST) + timedelta(minutes=screen * 25)
                    rows.append((film, venue, at, "2D", 180))
    cur = db.cursor()
    cur.executemany("""INSERT INTO shows (event, venue, starts_at, format, price_from) VALUES (%s, %s, %s, %s, %s)
        ON CONFLICT (venue, starts_at, format) DO UPDATE SET event = excluded.event
        WHERE excluded.event LIKE 'tmdb-%%' AND shows.event NOT LIKE 'tmdb-%%' AND shows.starts_at > now()
          AND NOT EXISTS (SELECT 1 FROM orders WHERE show_id = shows.id)""", rows)
    # A fixture is listed once, and again only after it has been played.
    for slug, _, _, _, venue, ahead, at, price in MATCHES:
        cur.execute(
            """INSERT INTO shows (event, venue, starts_at, format, price_from, on_sale_at)
               SELECT %s, %s, %s, 'Match', %s, %s
               WHERE NOT EXISTS (SELECT 1 FROM shows WHERE event = %s AND starts_at > now())
               ON CONFLICT DO NOTHING""",
            (slug, venue, datetime.combine(today + timedelta(days=ahead), at, IST), price,
             datetime.combine(today + timedelta(days=max(2, ahead - 5)), time(10, 0), IST), slug))
