"""Real films from TMDB, and the made-up ones that stand in without it."""
from datetime import timedelta

import pytest

import films
import main
from test_booking import buyer, hold

LIST = {"total_pages": 1, "results": [{"id": i, "original_language": "hi", "popularity": 100 - i} for i in (11, 12, 13)]}


def answers(found):
    """TMDB's list, then one film at a time."""
    def call(path, **_):
        if path == "discover/movie":
            return LIST
        return found(int(path.split("/")[1]))
    return call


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
    """A fresh week of made-up films, then TMDB answering when asked."""
    with main.pool.connection() as db:
        db.execute("TRUNCATE shows CASCADE")
        db.execute("DELETE FROM events WHERE slug LIKE 'tmdb-%'")
        main.catalogue.add_shows(db, main.today())
    main.filled = main.today()
    monkeypatch.setattr(films, "KEY", "k")
    monkeypatch.setattr(films, "call", answers(film))
    yield main.refresh_films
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
    odd = {11: film(11, adult=True), 12: film(12, poster_path=None), 13: film(13, videos={"results": []}, runtime=0, backdrop_path=None, images={"backdrops": []})}
    monkeypatch.setattr(films, "call", answers(odd.get))
    week()
    assert showing(api) == {"tmdb-13"}
    e = api.get("/api/cities/bengaluru").json()["events"][0]
    s = api.get(f"/api/shows/{e['venues'][0]['shows'][0]['id']}").json()
    assert e["minutes"] is None and s["stills"] == [e["poster"]], "a film with no scene pictures shows its poster"


def test_one_film_failing_does_not_lose_the_rest(api, week, monkeypatch):
    def some(i):
        if i == 12:
            raise films.Unreachable("timed out")
        return film(i)

    monkeypatch.setattr(films, "call", answers(some))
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
    with main.pool.connection() as db:
        db.execute("DELETE FROM shows WHERE starts_at > now() + interval '5 days'")
        db.execute("UPDATE events SET seen_on = seen_on - 1")
    monkeypatch.setattr(films, "call", down)
    main.filled = None
    assert showing(api) == {"tmdb-11", "tmdb-12", "tmdb-13"}
    with main.pool.connection() as db:
        last = db.execute("SELECT event FROM shows s JOIN events e ON e.slug = s.event WHERE e.kind = 'movie' AND starts_at > now() + interval '5 days'").fetchall()
    assert last and all(r["event"].startswith("tmdb-") for r in last), "yesterday's real films carry on"


def test_every_page_is_read_and_each_film_asked_for_in_its_own_language(monkeypatch):
    asked = {}

    def call(path, page="1", **params):
        if path == "discover/movie":
            return {"total_pages": 3, "results": [{"id": int(page) * 10 + i, "original_language": "ta", "popularity": 1} for i in range(5)]}
        asked[path] = params["include_video_language"]
        return film(int(path.split("/")[1]))

    monkeypatch.setattr(films, "KEY", "k")
    monkeypatch.setattr(films, "call", call)
    assert len(films.in_theatres()) == 15
    # Asked for a dozen languages, TMDB quietly answers for only the first.
    assert asked["movie/10"] == "ta,en,null"


def many(monkeypatch, n):
    """Lots of films, a quarter of them in Kannada and none of those popular."""
    monkeypatch.setattr(films, "call", lambda path, **_: {"total_pages": 1, "results": [
        {"id": i, "original_language": "kn" if i % 4 == 0 else "ta", "popularity": 1 if i % 4 == 0 else 500 - i} for i in range(100, 100 + n)]}
        if path == "discover/movie" else film(i := int(path.split("/")[1]), original_language="kn" if i % 4 == 0 else "ta", popularity=1 if i % 4 == 0 else 500 - i))


def test_every_film_plays_every_day_in_every_city(api, week, monkeypatch):
    many(monkeypatch, 120)
    week()
    for city in ("bengaluru", "kochi"):
        for day in api.get(f"/api/cities/{city}").json()["days"][1:]:
            got = api.get(f"/api/cities/{city}", params={"day": day}).json()["events"]
            assert len(got) == 120, (city, day)


def test_each_city_puts_its_own_language_first(api, week, monkeypatch):
    many(monkeypatch, 40)
    week()
    day = main.today() + timedelta(days=2)
    seen = {c: [e["language"] for e in api.get(f"/api/cities/{c}", params={"day": day}).json()["events"]] for c in ("bengaluru", "chennai")}
    assert seen["bengaluru"] == ["Kannada"] * 10 + ["Tamil"] * 30
    assert seen["chennai"] == ["Tamil"] * 30 + ["Kannada"] * 10
    events = api.get("/api/cities/bengaluru", params={"day": day}).json()["events"]
    shows = {e["slug"]: sum(len(v["shows"]) for v in e["venues"]) for e in events}
    assert shows["tmdb-100"] > shows["tmdb-139"], "local films get more shows than an unpopular visitor"


def test_a_film_released_midweek_joins_the_days_already_listed(api, week, monkeypatch):
    many(monkeypatch, 20)
    week()
    day = {"day": main.today() + timedelta(days=3)}
    before = api.get("/api/cities/delhi", params=day).json()["events"]
    with main.pool.connection() as db:
        db.execute("UPDATE events SET seen_on = seen_on - 1")
    many(monkeypatch, 21)
    week()
    after = api.get("/api/cities/delhi", params=day).json()["events"]
    ids = lambda es: {s["id"] for e in es for v in e["venues"] for s in v["shows"]}  # noqa: E731
    assert len(after) == 21 and ids(before) < ids(after), "and nothing already listed moves"


def test_tmdb_is_asked_once_a_day(api, week, monkeypatch):
    week()
    monkeypatch.setattr(films, "in_theatres", lambda: pytest.fail("asked again"))
    week()


def test_a_film_already_streaming_has_left_the_theatres():
    def released(on):
        return film(1, release_dates={"results": [{"iso_3166_1": "IN", "release_dates": [
            {"certification": "UA", "type": 3, "release_date": "2020-01-01T00:00:00.000Z"}, {"certification": "", "type": 4, "release_date": on}]}]})

    assert films.as_event(released("2020-02-01T00:00:00.000Z")) is None
    assert films.as_event(released("2999-02-01T00:00:00.000Z"))
