import json
from datetime import datetime, timedelta, timezone

import pytest

import main

ME = {"name": "Asha Rao", "email": "Asha@Example.com", "password": "monsoon-2027"}


def test_sign_up_then_out_then_in(api):
    assert api.get("/api/me").json() is None
    r = api.post("/api/sign-up", json=ME)
    assert r.status_code == 201 and "HttpOnly" in r.headers["set-cookie"] and "SameSite=lax" in r.headers["set-cookie"]
    assert api.get("/api/me").json() == {"name": "Asha Rao", "email": "asha@example.com"}
    old = api.cookies[main.COOKIE]
    api.post("/api/sign-out")
    api.cookies.set(main.COOKIE, old)
    assert api.get("/api/me").json() is None, "a signed-out cookie must stop working"
    assert api.post("/api/sign-in", json={"email": "asha@example.com ", "password": ME["password"]}).status_code == 200


def test_secrets_are_not_stored(api):
    api.post("/api/sign-up", json=ME)
    with main.pool.connection() as db:
        assert ME["password"] not in db.execute("SELECT password FROM users").fetchone()["password"]
        assert db.execute("SELECT token_hash FROM sessions").fetchone()["token_hash"] != api.cookies[main.COOKIE].encode()


def test_bad_details_are_refused(api):
    api.post("/api/sign-up", json=ME)
    assert api.post("/api/sign-up", json=ME | {"email": "ASHA@example.com"}).status_code == 409
    for bad in ({"password": "short"}, {"email": "nope"}, {"name": "  "}):
        assert api.post("/api/sign-up", json=ME | bad).status_code == 422
    a = api.post("/api/sign-in", json={"email": ME["email"], "password": "wrong-password"})
    b = api.post("/api/sign-in", json={"email": "nobody@example.com", "password": "wrong-password"})
    assert a.status_code == b.status_code == 401 and a.json() == b.json(), "must not reveal which emails exist"


def test_guessing_is_stopped(api):
    api.post("/api/sign-up", json=ME)
    for _ in range(main.TRIES):
        assert api.post("/api/sign-in", json={"email": ME["email"], "password": "guess-guess"}).status_code == 401
    assert api.post("/api/sign-in", json=ME).status_code == 429


def test_someone_else_guessing_does_not_lock_you_out(api):
    """Behind a host every request comes from the same machine, so the caller is told apart by the address it passes on."""
    api.post("/api/sign-up", json=ME)
    guess = lambda who: api.post("/api/sign-in", json={"email": ME["email"], "password": "guess-guess"}, headers={"x-forwarded-for": f"{who}, 10.0.0.1"}).status_code  # noqa: E731
    for _ in range(main.TRIES):
        assert guess("203.0.113.5") == 401
    assert guess("203.0.113.5") == 429
    assert api.post("/api/sign-in", json=ME, headers={"x-forwarded-for": "198.51.100.7, 10.0.0.1"}).status_code == 200


def test_changing_address_does_not_give_endless_guesses(api, monkeypatch):
    monkeypatch.setattr(main, "TRIES_ANYWHERE", 5)
    api.post("/api/sign-up", json=ME)
    codes = [api.post("/api/sign-in", json={"email": ME["email"], "password": "guess-guess"}, headers={"x-forwarded-for": f"203.0.113.{n}"}).status_code for n in range(6)]
    assert codes == [401] * 5 + [429]


def test_expired_session(api):
    api.post("/api/sign-up", json=ME)
    with main.pool.connection() as db:
        db.execute("UPDATE sessions SET expires_at = now() - interval '1 second'")
    assert api.get("/api/me").json() is None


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


def test_hold_a_stadium_seat(api):
    api.post("/api/sign-up", json=ME)
    show = a_match(api)["id"]
    r = api.post(f"/api/shows/{show}/hold", json={"seats": ["P1-1-C4", "P1-1-C5"]})
    assert r.status_code == 201, r.text
    assert r.json()["amount"] == 6000
    assert api.post(f"/api/shows/{show}/hold", json={"seats": ["P1-1-C400"]}).status_code == 422


def test_every_city_hosts_cricket_and_football(api):
    for c in api.get("/api/cities").json():
        for kind in ("cricket", "football"):
            r = api.get(f"/api/cities/{c['slug']}", params={"kind": kind}).json()
            assert r["kinds"] == ["movie", "cricket", "football"]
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
