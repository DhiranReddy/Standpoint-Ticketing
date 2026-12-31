"""Runs against a real Postgres. Set DATABASE_URL to one whose name contains "test"."""
import os
import sys
from datetime import datetime, timedelta, timezone

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402

ME = {"name": "Asha Rao", "email": "Asha@Example.com", "password": "monsoon-2027"}


assert "test" in main.DATABASE_URL.rsplit("/", 1)[-1], "these tests delete accounts, so the database name must contain 'test'"


@pytest.fixture(scope="module")
def client():
    with TestClient(main.app) as c:
        yield c


@pytest.fixture
def api(client):
    with main.pool.connection() as db:
        db.execute("TRUNCATE users, sessions, failed_logins")
    client.cookies.clear()
    return client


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
    r = api.get("/api/cities/bengaluru", params={"kind": "cricket"}).json()
    assert r["kinds"] == ["movie", "cricket", "football"]
    s = r["events"][0]["venues"][0]["shows"][0]
    assert s["on_sale_at"] < s["starts_at"]
    assert api.get(f"/api/shows/{s['id']}").json()["model"] is None
    assert api.get("/api/cities/atlantis").status_code == 404
    assert api.get("/api/shows/999999999").status_code == 404
    assert api.get("/api/cities/hyderabad").json()["kinds"] == ["movie", "cricket"]


def test_filling_the_week_twice_adds_nothing(api):
    with main.pool.connection() as db:
        # Start clean, so the test passes however often it has run on this database.
        db.execute("TRUNCATE shows")
        main.catalogue.add_shows(db, main.today())
        n = db.execute("SELECT count(*) AS n FROM shows").fetchone()["n"]
        main.catalogue.add_shows(db, main.today())
        assert db.execute("SELECT count(*) AS n FROM shows").fetchone()["n"] == n
        main.catalogue.add_shows(db, main.today() + timedelta(days=1))
        assert db.execute("SELECT count(*) AS n FROM shows").fetchone()["n"] > n
