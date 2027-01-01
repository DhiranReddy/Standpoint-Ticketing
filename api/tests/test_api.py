import json
from datetime import date, datetime, timedelta, timezone
from urllib.parse import parse_qs, urlsplit

import psycopg
import pytest

import auth
import booking
import catalogue
import main

ASHA = {"id": "0a0a0a0a-0000-4000-8000-000000000001", "email": "Asha@Example.com", "email_verified": True, "name": "Asha Rao"}


@pytest.fixture
def people(monkeypatch):
    """Stands in for the auth service: token -> (person, project). A code is good once."""
    known = {"asha-token": (ASHA, auth.PROJECT)}
    codes = {"asha-code": "asha-token"}

    def ask(path, token=None, body=None):
        if path == "token/exchange":
            if body["code"] not in codes or body["project_id"] != auth.PROJECT:
                raise auth.Refused
            return {"access_token": codes.pop(body["code"])}
        if token not in known:
            raise auth.Refused
        person, project = known[token]
        return {"user": person, "project_id": project}

    monkeypatch.setattr(auth, "ask", ask)
    return known


def sign_in(api, token="asha-token"):
    return api.post("/api/session", json={"access_token": token})


def test_sign_in_and_out(api, people):
    assert api.get("/api/me").json() is None
    r = sign_in(api)
    assert r.status_code == 201 and "HttpOnly" in r.headers["set-cookie"] and "SameSite=lax" in r.headers["set-cookie"]
    assert api.get("/api/me").json() == {"name": "Asha Rao", "email": "asha@example.com"}
    old = api.cookies[main.COOKIE]
    with main.pool.connection() as db:
        assert db.execute("SELECT token_hash FROM sessions").fetchone()["token_hash"] != old.encode(), "only a hash is kept"
    api.post("/api/sign-out")
    api.cookies.set(main.COOKIE, old)
    assert api.get("/api/me").json() is None, "a signed-out cookie must stop working"


def test_a_token_for_another_site_is_refused(api, people):
    """Any of the auth service's projects gets tokens for the same people. Only ours may sign in here."""
    people["elsewhere"] = (ASHA, "another-project")
    for token in ("elsewhere", "made-up"):
        assert sign_in(api, token).status_code == 401
    assert api.get("/api/me").json() is None


def test_the_auth_service_being_down_says_so(api, monkeypatch):
    def down(*_, **__):
        raise auth.Unreachable("down")
    monkeypatch.setattr(auth, "ask", down)
    assert sign_in(api).status_code == 502


def users():
    with main.pool.connection() as db:
        return db.execute("SELECT id, name, email FROM users ORDER BY id").fetchall()


def test_the_same_person_keeps_one_account(api, people):
    sign_in(api)
    people["asha-token"] = (ASHA | {"email": "asha@new.example.com"}, auth.PROJECT)
    sign_in(api)
    assert [u["email"] for u in users()] == ["asha@new.example.com"]


def test_coming_back_after_deleting_starts_afresh(api, people):
    sign_in(api)
    assert api.delete("/api/me").status_code == 204
    sign_in(api)
    assert [u["email"] for u in users()] == ["", "asha@example.com"]


def test_no_name_falls_back_to_the_email(api, people):
    people["asha-token"] = (ASHA | {"name": None}, auth.PROJECT)
    assert sign_in(api).json()["name"] == "asha"


def test_an_older_account_is_only_joined_by_a_proven_email(api, people):
    with main.pool.connection() as db:
        db.execute("INSERT INTO users (name, email) VALUES ('Asha R', 'asha@example.com')")
    people["asha-token"] = (ASHA | {"email_verified": False}, auth.PROJECT)
    sign_in(api)
    assert len(users()) == 2, "anyone can type an email, so an unproven one must not open somebody's account"
    with main.pool.connection() as db:
        db.execute("DELETE FROM users WHERE auth_id IS NOT NULL")
    people["asha-token"] = (ASHA, auth.PROJECT)
    sign_in(api)
    assert len(users()) == 1


def test_google_and_github_come_back_signed_in(api, people):
    r = api.get("/api/auth/google", params={"next": "/show/5?seats=A1"}, follow_redirects=False)
    to = urlsplit(r.headers["location"])
    assert r.status_code == 303 and r.headers["location"].startswith(f"{auth.URL}/oauth/google?")
    assert parse_qs(to.query) == {"project_id": [auth.PROJECT], "redirect_uri": [f"{main.SITE_URL}/api/auth/callback"]}
    r = api.get("/api/auth/callback", params={"code": "asha-code"}, follow_redirects=False)
    assert r.status_code == 303 and r.headers["location"] == f"{main.SITE_URL}/show/5?seats=A1"
    assert api.get("/api/me").json()["name"] == "Asha Rao"
    assert api.get("/api/auth/facebook", follow_redirects=False).status_code == 422


def test_a_sign_in_nobody_here_started_is_refused(api, people):
    """Otherwise a link could sign you in to somebody else's account without your noticing."""
    r = api.get("/api/auth/callback", params={"code": "asha-code"}, follow_redirects=False)
    assert "problem=" in r.headers["location"] and api.get("/api/me").json() is None


def test_a_sign_in_that_fails_goes_back_and_says_why(api, people):
    for answer in ({"error": "access_denied"}, {"error": "<script>"}, {"code": "used-up"}, {}):
        api.get("/api/auth/github", params={"next": "/tickets"}, follow_redirects=False)
        back = api.get("/api/auth/callback", params=answer, follow_redirects=False).headers["location"]
        assert back.startswith(f"{main.SITE_URL}/?") and parse_qs(urlsplit(back).query)["next"] == ["/tickets"]
        assert parse_qs(urlsplit(back).query)["problem"][0] in ("cancelled", "email", "failed")
    assert api.get("/api/me").json() is None


@pytest.mark.parametrize("next", ["https://evil.example", "//evil.example", "/\\evil.example", "tickets", "/a\nb"])
def test_signing_in_never_leaves_the_site(api, people, next):
    api.get("/api/auth/google", params={"next": next}, follow_redirects=False)
    assert api.get("/api/auth/callback", params={"code": "asha-code"}, follow_redirects=False).headers["location"] == f"{main.SITE_URL}/in"


def test_expired_session(api, people):
    sign_in(api)
    with main.pool.connection() as db:
        db.execute("UPDATE sessions SET expires_at = now() - interval '1 second'")
    assert api.get("/api/me").json() is None


def choose(api, city, **more):
    return api.post("/api/city", data={"city": city, **more}, follow_redirects=False)


def test_a_city_is_asked_for_once(api):
    assert api.get("/api/city").json() is None
    r = choose(api, "chennai")
    assert r.status_code == 303 and r.headers["location"] == "/in/chennai"
    assert api.get("/api/city").json()["name"] == "Chennai"
    assert choose(api, "kolkata", kind="football").headers["location"] == "/in/kolkata?kind=football"
    assert api.get("/api/city").json()["slug"] == "kolkata", "choosing again changes it"


def test_a_city_chosen_before_signing_in_follows_the_account(api, people):
    choose(api, "chennai")
    sign_in(api)
    api.cookies.clear()
    sign_in(api)
    assert api.get("/api/city").json()["slug"] == "chennai", "another device doesn't ask again"
    choose(api, "delhi")
    api.cookies.clear()
    choose(api, "mumbai")
    sign_in(api)
    assert api.get("/api/city").json()["slug"] == "delhi", "the account's own choice wins over whoever used this browser before"


def test_a_made_up_city_is_never_remembered(api, people):
    sign_in(api)
    assert choose(api, "//evil.example").status_code == 404
    assert choose(api, "delhi", kind="//evil.example").headers["location"] == "/in/delhi"
    api.post("/api/sign-out")
    api.cookies.set(main.CITY, "atlantis")
    assert api.get("/api/city").json() is None
    assert sign_in(api).status_code == 201


def test_every_city_has_films_all_week(api):
    for c in api.get("/api/cities").json():
        first = api.get(f"/api/cities/{c['slug']}").json()
        assert len(first["days"]) >= main.catalogue.DAYS - 1
        for d in first["days"]:
            r = api.get(f"/api/cities/{c['slug']}", params={"day": d}).json()
            assert r["day"] == d and r["events"]
            for e in r["events"]:
                for v in e["venues"]:
                    for s in v["shows"]:
                        at = datetime.fromisoformat(s["starts_at"])
                        assert at > datetime.now(timezone.utc) and str(at.astimezone(main.catalogue.IST).date()) == d


def test_matches_and_missing_things(api):
    r = api.get("/api/cities/kolkata", params={"kind": "football"}).json()
    assert r["kinds"] == ["movie", "cricket", "football"]
    s = r["events"][0]["venues"][0]["shows"][0]
    assert s["on_sale_at"] is None, "the ground is built, so its seats are on sale"
    assert api.get(f"/api/shows/{s['id']}").json()["model"] == "kolkata-football"
    assert api.get("/api/cities/atlantis").status_code == 404
    assert api.get("/api/shows/999999999").status_code == 404


def a_match(api, city="bengaluru", kind="cricket"):
    return api.get(f"/api/cities/{city}", params={"kind": kind}).json()["events"][0]["venues"][0]["shows"][0]


@pytest.mark.parametrize("model", main.catalogue.STADIUMS)
def test_a_stadium_has_the_seats_its_config_promises(api, model):
    named = list(main.catalogue.stadium_seats(model))
    assert len({seat for _, seat, _, _ in named}) == len(named) == json.loads((main.catalogue.HALLS / f"{model}.json").read_text())["seats"]
    with main.pool.connection() as db:
        assert db.execute("SELECT count(*) AS n FROM seats WHERE model = %s", (model,)).fetchone()["n"] == len(named)


def test_a_built_stadium_is_on_sale_at_its_cheapest_seat(api):
    s = a_match(api)
    assert s["on_sale_at"] is None
    assert api.get(f"/api/shows/{s['id']}").json()["model"] == "bengaluru-cricket"
    with main.pool.connection() as db:
        assert s["price_from"] == db.execute("SELECT min(price) AS p FROM seats WHERE model = 'bengaluru-cricket'").fetchone()["p"]


def test_hold_a_stadium_seat(api, people):
    sign_in(api)
    show = a_match(api)["id"]
    r = api.post(f"/api/shows/{show}/hold", json={"seats": ["P1-1-C4", "P1-1-C5"]})
    assert r.status_code == 201, r.text
    assert r.json()["amount"] == 6000
    assert api.post(f"/api/shows/{show}/hold", json={"seats": ["P1-1-C400"]}).status_code == 422


def test_every_city_hosts_cricket_and_football(api):
    for c in api.get("/api/cities").json():
        for kind in ("cricket", "football"):
            r = api.get(f"/api/cities/{c['slug']}", params={"kind": kind}).json()
            assert r["kinds"][:3] == ["movie", "cricket", "football"]
            assert len(r["events"]) >= 5, (c["slug"], kind)
            assert all(e["title"].startswith(r["events"][0]["title"].split(" v ")[0]) for e in r["events"]), "home games only"


def test_no_team_plays_twice_in_a_day():
    booked = set()
    for slug, _, title, _, _, ahead, _, _ in main.catalogue.MATCHES:
        for team in title.split(" v "):
            assert (team, ahead) not in booked, slug
            booked.add((team, ahead))


def test_filling_the_week_twice_adds_nothing(api):
    with main.pool.connection() as db:
        # Start clean, so the test passes however often it has run on this database.
        db.execute("TRUNCATE shows CASCADE")
        main.catalogue.add_shows(db, main.today())
        n = db.execute("SELECT count(*) AS n FROM shows").fetchone()["n"]
        main.catalogue.add_shows(db, main.today())
        assert db.execute("SELECT count(*) AS n FROM shows").fetchone()["n"] == n
        main.catalogue.add_shows(db, main.today() + timedelta(days=1))
        assert db.execute("SELECT count(*) AS n FROM shows").fetchone()["n"] > n


def test_cinemas_get_a_hall_of_their_own_size(api):
    halls = {v[0]: v[6] for v in main.catalogue.VENUES if v[5] == "cinema"}
    assert halls["pvr-directors-cut-brigade-road-bengaluru"] == "cinema_small"
    assert halls["sandhya-70mm-rtc-x-roads-hyderabad"] == "cinema_large"
    assert halls["pvr-orion-mall-rajajinagar-bengaluru"] == "cinema"
    # A name in the lists that no cinema has would quietly do nothing.
    assert main.catalogue.SMALL | main.catalogue.LARGE <= {name for halls in main.catalogue.CINEMAS.values() for name, _ in halls}
    with main.pool.connection() as db:
        main.catalogue.add_shows(db, main.today())
        sizes = {r["model"]: r["n"] for r in db.execute("SELECT model, count(*) AS n FROM seats WHERE model LIKE 'cinema%' GROUP BY model")}
        assert sizes == {"cinema": 243, "cinema_small": 89, "cinema_large": 396}
        wrong = db.execute("""SELECT count(*) AS n FROM shows s JOIN venues v ON v.slug = s.venue
                              WHERE s.price_from <> (SELECT min(price) FROM seats WHERE model = coalesce(s.model, v.model))""").fetchone()["n"]
        assert wrong == 0, "the listing shows the hall's real cheapest price"


def test_old_shows_nobody_booked_are_cleared_away(api, people):
    sign_in(api)
    with main.pool.connection() as db:
        booked, free, recent = [db.execute("""INSERT INTO shows (event, venue, starts_at, format, price_from, model)
                                              VALUES ('carrom', 'maison-pvr-bandra-kurla-complex-mumbai', now() + interval '4 days' + random() * interval '1 day', '2D', 180, 'cinema') RETURNING id""").fetchone()["id"] for _ in range(3)]
    assert api.post(f"/api/shows/{booked}/hold", json={"seats": ["M16"]}).status_code == 201
    with main.pool.connection() as db:
        db.execute("UPDATE shows SET starts_at = starts_at - interval '8 days' WHERE id = ANY(%s)", ([booked, free],))
        db.execute("UPDATE shows SET starts_at = now() - interval '3 hours' WHERE id = %s", (recent,))
        main.catalogue.add_shows(db, main.today())
    assert [api.get(f"/api/shows/{s}").status_code for s in (booked, free, recent)] == [200, 404, 200]


def test_a_booked_show_keeps_the_hall_it_was_booked_in(api, people):
    """When a cinema gets a different hall, M16 may not exist there. Shows nobody booked just move."""
    sign_in(api)
    with main.pool.connection() as db:
        db.execute("UPDATE venues SET model = 'cinema' WHERE slug = 'maison-pvr-bandra-kurla-complex-mumbai'")
        booked, free = [db.execute("""INSERT INTO shows (event, venue, starts_at, format, price_from)
                                      VALUES ('carrom', 'maison-pvr-bandra-kurla-complex-mumbai', now() + interval '3 days' + random() * interval '1 day', '2D', 180) RETURNING id""").fetchone()["id"] for _ in range(2)]
    assert api.post(f"/api/shows/{booked}/hold", json={"seats": ["M16"]}).status_code == 201
    with main.pool.connection() as db:
        main.catalogue.seed(db)
    hall = lambda show: api.get(f"/api/shows/{show}").json()["model"]  # noqa: E731
    assert (hall(booked), hall(free)) == ("cinema", "cinema_small")
    assert api.post(f"/api/shows/{booked}/hold", json={"seats": ["M15"]}).status_code == 201
    assert api.post(f"/api/shows/{free}/hold", json={"seats": ["M15"]}).status_code == 422


def test_seats_are_loaded_again_only_when_a_ground_changes(api, monkeypatch):
    drawn = []
    real = main.catalogue.stadium_seats
    monkeypatch.setattr(main.catalogue, "stadium_seats", lambda m: drawn.append(m) or real(m))
    with main.pool.connection() as db:
        count = lambda: db.execute("SELECT count(*) AS n FROM seats WHERE model = 'mumbai-football'").fetchone()["n"]  # noqa: E731
        main.catalogue.seed(db)
        assert drawn == []
        smaller = json.loads(json.dumps(main.catalogue.STADIUMS["mumbai-football"]))
        gone = smaller["stands"].pop()
        monkeypatch.setitem(main.catalogue.STADIUMS, "mumbai-football", smaller)
        before = count()
        main.catalogue.seed(db)
        assert drawn and count() < before, gone["code"]
        db.rollback()


# ---- Real names --------------------------------------------------------------

def test_every_city_has_its_own_real_cinemas_and_grounds():
    venues = main.catalogue.VENUES
    assert len({v[0] for v in venues}) == len(venues)
    for city, *_ in main.catalogue.CITIES:
        here = [v for v in venues if v[1] == city]
        assert sum(v[5] == "cinema" for v in here) >= 10, city
        assert {v[5] for v in here} >= {"cricket", "football"}
    assert ("bengaluru-cricket", "bengaluru", "M. Chinnaswamy Stadium") in [v[:3] for v in venues]


def test_an_older_database_gets_the_real_names_and_keeps_its_bookings(api):
    """The names used to be made up. Bookings stay where they were made; everything else moves or goes."""
    with main.pool.connection() as db:
        one = lambda q, *a: db.execute(q, a).fetchone()  # noqa: E731
        db.execute("INSERT INTO venues VALUES ('old-oval', 'bengaluru', 'Old Oval', NULL, 'Town', 'cricket', NULL), ('old-talkies', 'bengaluru', 'Old Talkies', NULL, 'Town', 'cinema', 'cinema'), ('older-talkies', 'bengaluru', 'Older Talkies', NULL, 'Town', 'cinema', 'cinema')")
        add = "INSERT INTO shows (event, venue, starts_at, format, price_from) VALUES (%s, %s, now() + interval '3 days', '2D', 180) RETURNING id"
        match, kept, _ = [one(add, e, v)["id"] for e, v in (("cricket-bengaluru-mumbai", "old-oval"), ("carrom", "old-talkies"), ("carrom", "older-talkies"))]
        buyer = one("INSERT INTO users (name, email) VALUES ('B', 'b@example.com') RETURNING id")["id"]
        db.execute("INSERT INTO orders (user_id, show_id, seats, amount, expires_at) VALUES (%s, %s, '{A1}', 180, now())", (buyer, kept))
        db.execute("UPDATE events SET title = 'Old Name v Other' WHERE slug = 'cricket-bengaluru-mumbai'")
        main.catalogue.seed(db)
        assert one("SELECT venue FROM shows WHERE id = %s", match)["venue"] == "bengaluru-cricket"
        assert one("SELECT title FROM events WHERE slug = 'cricket-bengaluru-mumbai'")["title"] == "Royal Challengers Bengaluru v Mumbai Indians"
        assert [r["slug"] for r in db.execute("SELECT slug FROM venues WHERE slug LIKE 'old%'")] == ["old-talkies"]
        db.rollback()


@pytest.mark.parametrize("d", range(7))
def test_the_race_is_the_day_after_qualifying(d):
    today = date(2026, 12, 28) + timedelta(days=d)
    qualifying = catalogue.match_day("racing-delhi-qualifying", 10, today)
    assert (qualifying.weekday(), catalogue.match_day("racing-delhi-race", 10, today) - qualifying) == (5, timedelta(days=1))


def test_delhi_has_a_race_weekend(api):
    r = api.get("/api/cities/delhi", params={"kind": "racing"}).json()
    assert r["kinds"] == ["movie", "cricket", "football", "racing"]
    days = {e["title"]: datetime.fromisoformat(e["venues"][0]["shows"][0]["starts_at"]).astimezone(main.catalogue.IST) for e in r["events"]}
    assert sorted(d.weekday() for d in days.values()) == [5, 6]
    assert r["events"][0]["venues"][0]["name"] == "Buddh International Circuit"


# ---- Seats other people already have ------------------------------------------

def test_some_seats_are_taken_before_anyone_books(api, people, monkeypatch):
    monkeypatch.setattr(booking, "PRESOLD", True)
    sign_in(api)
    show = a_match(api)["id"]
    assert api.get(f"/api/shows/{show}").json()["presold"] is True
    seats = [s for _, s, _, _ in main.catalogue.stadium_seats("bengaluru-cricket")]
    gone = [s for s in seats if booking.presold(show, s)]
    assert 0.08 < len(gone) / len(seats) < 0.5
    free = next(s for s in seats if s not in set(gone))
    assert api.post(f"/api/shows/{show}/hold", json={"seats": [free, gone[0]]}).status_code == 409
    assert api.post(f"/api/shows/{show}/hold", json={"seats": [free]}).status_code == 201


def test_which_seats_are_taken_never_changes_and_differs_by_show():
    seats = [f"H{n}" for n in range(1, 25)] + [f"P1-1-C{n}" for n in range(1, 25)]
    one, two = ([s for s in seats if booking.presold(show, s)] for show in (7, 8))
    assert one == [s for s in seats if booking.presold(7, s)] and one != two
    # The same list is in web/lib/presold.test.ts, because the site works it out too.
    assert " ".join(one) == json.loads((main.catalogue.HALLS.parent / "lib/presold.json").read_text())["7"]


def test_a_database_that_went_to_sleep_costs_nobody_an_error(api):
    """Neon closes every connection when it sleeps, and the pool must notice before a visitor does."""
    with psycopg.connect(main.DATABASE_URL, autocommit=True) as other:
        other.execute("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid()")
    assert api.get("/api/cities").status_code == 200
