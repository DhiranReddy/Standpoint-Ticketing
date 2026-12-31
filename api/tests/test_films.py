"""Real films from TMDB, and the made-up ones that stand in without it."""
import pytest

import films
import main
from test_booking import buyer, hold

LIST = {"results": [{"id": i} for i in (11, 12, 13)]}


def film(i, **changes):
    return {
        "id": i, "title": f"Film {i}", "original_title": "फ़िल्म", "original_language": "hi", "runtime": 140, "overview": "A story.",
        "adult": False, "genres": [{"name": "Drama"}, {"name": "Crime"}], "poster_path": f"/p{i}.jpg", "backdrop_path": f"/b{i}.jpg",
        "images": {"backdrops": [{"file_path": f"/b{i}.jpg"}, {"file_path": f"/c{i}.jpg"}]},
        "release_dates": {"results": [{"iso_3166_1": "US", "release_dates": [{"certification": "R"}]},
                                      {"iso_3166_1": "IN", "release_dates": [{"certification": ""}, {"certification": "UA"}]}]},
        "videos": {"results": [{"site": "YouTube", "type": "Teaser", "official": True, "key": "teaser00000"},
                               {"site": "Vimeo", "type": "Trailer", "official": True, "key": "999"},
                               {"site": "YouTube", "type": "Trailer", "official": False, "key": "fanmade0000"},
                               {"site": "YouTube", "type": "Trailer", "official": True, "key": "official000"}]},
    } | changes


@pytest.fixture
def week(api, monkeypatch):
    """A fresh week of made-up films, then TMDB answering for the next fill."""
    def fill():
        main.filled = None
        api.get("/api/cities/bengaluru")

    with main.pool.connection() as db:
        db.execute("TRUNCATE shows CASCADE")
        db.execute("DELETE FROM events WHERE slug LIKE 'tmdb-%'")
    fill()
    monkeypatch.setattr(films, "KEY", "k")
    monkeypatch.setattr(films, "call", lambda path, **_: LIST if path == "movie/now_playing" else film(int(path.split("/")[1])))
    yield fill
    main.filled = None
    with main.pool.connection() as db:
        db.execute("TRUNCATE shows CASCADE")
        db.execute("DELETE FROM events WHERE slug LIKE 'tmdb-%'")


def showing(api):
    return {e["slug"] for e in api.get("/api/cities/bengaluru").json()["events"]}


def test_films_in_theatres_take_over_the_week(api, week):
    assert "carrom" in showing(api)
    week()
    r = api.get("/api/cities/bengaluru").json()["events"]
    assert {e["slug"] for e in r} == {"tmdb-11", "tmdb-12", "tmdb-13"}
    e = next(e for e in r if e["slug"] == "tmdb-11")
    assert (e["language"], e["genre"], e["certificate"], e["minutes"]) == ("Hindi", "Drama", "UA", 140)
    assert e["poster"] == "https://image.tmdb.org/t/p/w780/p11.jpg"
    s = api.get(f"/api/shows/{e['venues'][0]['shows'][0]['id']}").json()
    assert s["trailer"] == "official000"
    assert s["stills"] == ["https://image.tmdb.org/t/p/w1280/b11.jpg", "https://image.tmdb.org/t/p/w1280/c11.jpg"]


def test_a_booked_show_never_changes_film(api, week):
    sid = api.get("/api/cities/bengaluru").json()["events"][0]["venues"][0]["shows"][0]["id"]
    before = api.get(f"/api/shows/{sid}").json()["event"]
    assert hold(api, sid, buyer(), "H11").status_code == 201
    week()
    assert api.get(f"/api/shows/{sid}").json()["event"] == before


def test_films_that_cannot_be_shown_are_left_out(api, week, monkeypatch):
    odd = {11: film(11, runtime=0), 12: film(12, poster_path=None), 13: film(13, videos={"results": []})}
    monkeypatch.setattr(films, "call", lambda path, **_: LIST if path == "movie/now_playing" else odd[int(path.split("/")[1])])
    week()
    assert showing(api) == {"tmdb-13"}


def test_one_film_failing_does_not_lose_the_rest(api, week, monkeypatch):
    def call(path, **_):
        if path == "movie/12":
            raise films.Unreachable("timed out")
        return LIST if path == "movie/now_playing" else film(int(path.split("/")[1]))

    monkeypatch.setattr(films, "call", call)
    week()
    assert showing(api) == {"tmdb-11", "tmdb-13"}


def test_the_site_still_works_when_tmdb_does_not_answer(api, week, monkeypatch):
    def down(*_, **__):
        raise films.Unreachable("blocked")

    ok = films.call
    monkeypatch.setattr(films, "call", down)
    week()
    assert "carrom" in showing(api), "made-up films stand in"
    monkeypatch.setattr(films, "call", ok)
    week()
    monkeypatch.setattr(films, "call", down)
    with main.pool.connection() as db:
        db.execute("DELETE FROM shows WHERE starts_at > now() + interval '5 days'")
    week()
    with main.pool.connection() as db:
        last = db.execute("SELECT event FROM shows s JOIN events e ON e.slug = s.event WHERE e.kind = 'movie' AND starts_at > now() + interval '5 days'").fetchall()
    assert last and all(r["event"].startswith("tmdb-") for r in last), "yesterday's real films carry on"
