"""Films in Indian theatres now, from TMDB. Without a key, or without an answer, the made-up films stay.

This product uses the TMDB API but is not endorsed or certified by TMDB.
"""
import json
import logging
import os
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from threading import Event

KEY = os.environ.get("TMDB_API_KEY", "")
# TMDB's second address. Some Indian networks block api.themoviedb.org.
API = os.environ.get("TMDB_API", "https://api.tmdb.org/3")
IMAGES = "https://image.tmdb.org/t/p"
DIGITAL = 4
LANGUAGES = {"hi": "Hindi", "kn": "Kannada", "ta": "Tamil", "te": "Telugu", "ml": "Malayalam", "bn": "Bengali", "mr": "Marathi", "pa": "Punjabi",
             "gu": "Gujarati", "or": "Odia", "as": "Assamese", "ur": "Urdu", "bho": "Bhojpuri", "ks": "Kashmiri", "ne": "Nepali", "en": "English",
             "ja": "Japanese", "ko": "Korean", "zh": "Chinese", "fr": "French", "es": "Spanish", "de": "German", "it": "Italian", "sv": "Swedish",
             "nl": "Dutch", "tr": "Turkish", "id": "Indonesian", "ru": "Russian"}
# Set when the API shuts down, so a half-done fetch doesn't hold it up.
stopping = Event()


class Unreachable(Exception):
    """TMDB is blocked, down, or doesn't like the key."""


def call(path: str, **params: str) -> dict:
    # TMDB hands out a short key and a long token; either works here.
    token = KEY.startswith("eyJ")
    query = urllib.parse.urlencode(params if token else params | {"api_key": KEY})
    request = urllib.request.Request(f"{API}/{path}?{query}", headers={"Authorization": f"Bearer {KEY}"} if token else {})
    # Now and then an answer stalls, and asking again gets it.
    for last in (False, True):
        if stopping.is_set():
            raise Unreachable("shutting down")
        try:
            with urllib.request.urlopen(request, timeout=5) as r:
                return json.load(r)
        except (OSError, ValueError) as e:
            if last:
                # The address holds the key, so only the reason is kept.
                raise Unreachable(str(e)) from None


def trailer(videos: list[dict]) -> str | None:
    """The YouTube name of the best trailer: a full one before a teaser, official before not."""
    found = [v for v in videos if v["site"] == "YouTube" and v["type"] in ("Trailer", "Teaser")]
    return min(found, key=lambda v: (v["type"] != "Trailer", not v.get("official")))["key"] if found else None


def as_event(m: dict) -> dict | None:
    """One film in our own words, or None if it can't be listed."""
    if m.get("adult") or not m.get("poster_path"):
        return None
    here = [d for c in m["release_dates"]["results"] if c["iso_3166_1"] == "IN" for d in c["release_dates"]]
    if any(d.get("type") == DIGITAL and d["release_date"][:10] <= str(date.today()) for d in here):
        return None  # Already streaming, so it has left the theatres.
    ratings = [d["certification"] for d in here if d["certification"]]
    stills = dict.fromkeys(p for p in [m.get("backdrop_path"), *(b["file_path"] for b in m["images"]["backdrops"])] if p)
    poster = f"{IMAGES}/w780{m['poster_path']}"
    return {
        "slug": f"tmdb-{m['id']}", "title": m["title"], "local_title": m["original_title"] if m["original_title"] != m["title"] else None,
        "language": LANGUAGES.get(m["original_language"]), "certificate": ratings[0] if ratings else None, "minutes": m.get("runtime") or None,
        "genre": m["genres"][0]["name"] if m["genres"] else None, "about": m["overview"],
        "poster": poster, "stills": [f"{IMAGES}/w1280{p}" for p in list(stills)[:5]] or [poster], "trailer": trailer(m["videos"]["results"]),
        "popularity": m.get("popularity", 0),
    }


def details(m: dict) -> dict | None:
    try:
        # Asked for many languages at once, TMDB quietly answers for only the first.
        return as_event(call(f"movie/{m['id']}", append_to_response="videos,release_dates,images", include_image_language="null",
                             include_video_language=f"{m['original_language']},en,null"))
    except Unreachable:
        return None


def in_theatres() -> list[dict]:
    """Every film released in India in the last six weeks. About 150 requests, so never while somebody waits."""
    today = date.today()
    asked = {"region": "IN", "with_release_type": "2|3", "sort_by": "popularity.desc",
             "release_date.gte": str(today - timedelta(days=42)), "release_date.lte": str(today)}
    try:
        with ThreadPoolExecutor(8) as pool:
            first = call("discover/movie", **asked)
            rest = pool.map(lambda n: call("discover/movie", page=str(n), **asked), range(2, first["total_pages"] + 1))
            # A film can move between pages while they are being read.
            every = {m["id"]: m for page in (first, *rest) for m in page["results"]}
            return [f for f in pool.map(details, every.values()) if f]
    except Unreachable as e:
        logging.getLogger("uvicorn.error").warning("No films from TMDB: %s", e)
        return []


def save(db, found: list[dict]):
    db.cursor().executemany(
        """INSERT INTO events (slug, kind, title, local_title, language, certificate, minutes, genre, about, poster, stills, trailer, popularity, seen_on)
           VALUES (%(slug)s, 'movie', %(title)s, %(local_title)s, %(language)s, %(certificate)s, %(minutes)s, %(genre)s, %(about)s, %(poster)s, %(stills)s, %(trailer)s,
                   %(popularity)s, current_date)
           ON CONFLICT (slug) DO UPDATE SET title = excluded.title, local_title = excluded.local_title, language = excluded.language, certificate = excluded.certificate,
             minutes = excluded.minutes, genre = excluded.genre, about = excluded.about, poster = excluded.poster, stills = excluded.stills, trailer = excluded.trailer,
             popularity = excluded.popularity, seen_on = excluded.seen_on""", found)


def asked_today(db) -> bool:
    return db.execute("SELECT 1 FROM events WHERE seen_on = current_date LIMIT 1").fetchone() is not None


def known(db) -> list[tuple[str, str]]:
    """The films TMDB listed last time it answered, most popular first."""
    if not KEY:
        return []
    return [(r["slug"], r["language"]) for r in db.execute(
        "SELECT slug, language FROM events WHERE seen_on = (SELECT max(seen_on) FROM events) ORDER BY popularity DESC, slug")]
