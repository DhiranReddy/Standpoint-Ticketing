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

KEY = os.environ.get("TMDB_API_KEY", "")
# TMDB's second address. Some Indian networks block api.themoviedb.org.
API = os.environ.get("TMDB_API", "https://api.tmdb.org/3")
IMAGES = "https://image.tmdb.org/t/p"
# Mostly Indian films, because TMDB ranks by what the whole world looks up.
INDIAN, MOST = 7, 10
DIGITAL = 4
LANGUAGES = {"hi": "Hindi", "kn": "Kannada", "ta": "Tamil", "te": "Telugu", "ml": "Malayalam", "bn": "Bengali", "mr": "Marathi", "pa": "Punjabi",
             "gu": "Gujarati", "en": "English", "ja": "Japanese", "ko": "Korean"}


class Unreachable(Exception):
    """TMDB is blocked, down, or doesn't like the key."""


def call(path: str, **params: str) -> dict:
    # TMDB hands out a short key and a long token; either works here.
    token = KEY.startswith("eyJ")
    query = urllib.parse.urlencode(params if token else params | {"api_key": KEY})
    request = urllib.request.Request(f"{API}/{path}?{query}", headers={"Authorization": f"Bearer {KEY}"} if token else {})
    # Now and then an answer stalls, and asking again gets it.
    for last in (False, True):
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
    """One film in our own words, or None if there isn't enough to list and project it."""
    if m.get("adult") or not (m.get("runtime") and m.get("poster_path") and m.get("backdrop_path")):
        return None
    here = [d for c in m["release_dates"]["results"] if c["iso_3166_1"] == "IN" for d in c["release_dates"]]
    if any(d.get("type") == DIGITAL and d["release_date"][:10] <= str(date.today()) for d in here):
        return None  # Already streaming, so it has left the theatres.
    ratings = [d["certification"] for d in here if d["certification"]]
    stills = dict.fromkeys([m["backdrop_path"], *(b["file_path"] for b in m["images"]["backdrops"])])
    return {
        "slug": f"tmdb-{m['id']}", "title": m["title"], "local_title": m["original_title"] if m["original_title"] != m["title"] else None,
        "language": LANGUAGES.get(m["original_language"]), "certificate": ratings[0] if ratings else None, "minutes": m["runtime"],
        "genre": m["genres"][0]["name"] if m["genres"] else None, "about": m["overview"],
        "poster": f"{IMAGES}/w780{m['poster_path']}", "stills": [f"{IMAGES}/w1280{p}" for p in list(stills)[:5]], "trailer": trailer(m["videos"]["results"]),
    }


def details(m: dict) -> dict | None:
    try:
        # Asked for many languages at once, TMDB quietly answers for only the first.
        return as_event(call(f"movie/{m['id']}", append_to_response="videos,release_dates,images", include_image_language="null",
                             include_video_language=f"{m['original_language']},en,null"))
    except Unreachable:
        return None


def in_theatres() -> list[dict]:
    if not KEY:
        return []
    today = date.today()
    try:
        indian = call("discover/movie", region="IN", with_release_type="2|3", sort_by="popularity.desc", with_original_language="hi|kn|ta|te|ml|bn|mr|pa|gu",
                      **{"release_date.gte": str(today - timedelta(days=42)), "release_date.lte": str(today)})["results"]
        others = [m for m in call("movie/now_playing", region="IN")["results"] if m["id"] not in {i["id"] for i in indian}]
    except Unreachable as e:
        logging.getLogger("uvicorn.error").warning("No films from TMDB: %s", e)
        return []
    with ThreadPoolExecutor(8) as pool:
        first, rest = ([f for f in pool.map(details, films) if f] for films in (indian, others))
    first = first[:INDIAN]
    return first + rest[:MOST - len(first)]


def save(db, found: list[dict]) -> list[str]:
    """Stores the films and returns what to schedule. If TMDB said nothing, the real films already showing carry on."""
    cur = db.cursor()
    cur.executemany(
        """INSERT INTO events (slug, kind, title, local_title, language, certificate, minutes, genre, about, poster, stills, trailer)
           VALUES (%(slug)s, 'movie', %(title)s, %(local_title)s, %(language)s, %(certificate)s, %(minutes)s, %(genre)s, %(about)s, %(poster)s, %(stills)s, %(trailer)s)
           ON CONFLICT (slug) DO UPDATE SET title = excluded.title, local_title = excluded.local_title, language = excluded.language, certificate = excluded.certificate,
             minutes = excluded.minutes, genre = excluded.genre, about = excluded.about, poster = excluded.poster, stills = excluded.stills, trailer = excluded.trailer""", found)
    if found or not KEY:
        return [f["slug"] for f in found]
    return [r["event"] for r in db.execute("SELECT DISTINCT event FROM shows WHERE event LIKE 'tmdb-%' AND starts_at > now() ORDER BY event")]
