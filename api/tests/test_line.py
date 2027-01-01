"""The waiting line: arrival order, a full house, and holds only for people whose turn it is."""
import time
from concurrent.futures import ThreadPoolExecutor

import pytest

import line
import main
from test_booking import buyer, hold, razorpay, show, start_paying, webhook  # noqa: F401


@pytest.fixture(autouse=True)
def small(monkeypatch):
    monkeypatch.setattr(line, "ROOM", 2)


def stand_in(api, show, who):
    return api.post(f"/api/shows/{show}/line", headers=who).json()


def later(sql):
    """Time passes for everyone, and somebody is due to look at the line again."""
    with main.pool.connection() as db:
        db.execute(sql)
        db.execute("UPDATE lines SET moved_at = '-infinity'")


def test_a_quiet_show_has_no_line(api, show):
    assert stand_in(api, show, buyer(1)) == {"waiting": None}


def test_people_wait_in_the_order_they_came(api, show):
    people = [buyer(n) for n in range(6)]
    assert [stand_in(api, show, p)["waiting"] for p in people] == [None, None, 1, 2, 3, 4]
    # Asking again, or opening a second tab, keeps the same place.
    assert [stand_in(api, show, p)["waiting"] for p in people] == [None, None, 1, 2, 3, 4]


def test_only_people_whose_turn_it_is_can_hold(api, show):
    first, second, third = buyer(1), buyer(2), buyer(3)
    for p in (first, second, third):
        stand_in(api, show, p)
    refused = hold(api, show, third, "A1")
    assert refused.status_code == 429 and "line" in refused.json()["detail"]
    assert hold(api, show, first, "A1").status_code == 201


def test_holding_without_joining_first_joins_the_line(api, show):
    people = [buyer(n) for n in range(3)]
    assert [hold(api, show, p, f"A{n + 1}").status_code for n, p in enumerate(people)] == [201, 201, 429]
    assert stand_in(api, show, people[2])["waiting"] == 1


def test_paying_makes_room_for_the_next_person(api, show):
    first, second, third, fourth = [buyer(n) for n in range(4)]
    for p in (first, second, third, fourth):
        stand_in(api, show, p)
    order = hold(api, show, first, "A1").json()
    webhook(api, start_paying(api, first, order["id"]), order["amount"])
    later("SELECT 1")
    assert stand_in(api, show, fourth)["waiting"] == 1
    assert stand_in(api, show, third)["waiting"] is None


def test_people_who_leave_make_room_but_can_come_back(api, show):
    first, second, third = buyer(1), buyer(2), buyer(3)
    for p in (first, second, third):
        stand_in(api, show, p)
    later("UPDATE line SET seen_at = now() - interval '10 minutes' WHERE place = 1")
    assert stand_in(api, show, third)["waiting"] is None
    assert hold(api, show, first, "A1").status_code == 201


def test_a_turn_ends_and_the_next_one_starts_at_the_back(api, show):
    people = [buyer(n) for n in range(4)]
    for p in people:
        stand_in(api, show, p)
    later("UPDATE line SET let_in_at = now() - interval '1 hour' WHERE place = 1")
    assert stand_in(api, show, people[0])["waiting"] == 2


def test_watching_the_seats_keeps_your_place_inside(api, show):
    first, second, third = buyer(1), buyer(2), buyer(3)
    for p in (first, second, third):
        stand_in(api, show, p)
    later("UPDATE line SET seen_at = now() - interval '80 seconds' WHERE let_in_at IS NOT NULL")
    for p in (first, second):
        api.get(f"/api/shows/{show}/seats", headers=p)
    later("UPDATE line SET seen_at = seen_at - interval '20 seconds'")
    assert stand_in(api, show, third)["waiting"] == 1


def test_forty_arriving_together_each_get_their_own_place(api, show):
    people = [buyer(n) for n in range(40)]
    with ThreadPoolExecutor(40) as crowd:
        got = list(crowd.map(lambda p: stand_in(api, show, p)["waiting"], people * 2))
    later("SELECT 1")
    places = [stand_in(api, show, p)["waiting"] for p in people]
    assert places.count(None) == 2 and sorted(p for p in places if p) == list(range(1, 39))
    assert got.count(None) >= 2


def test_each_show_has_its_own_line_and_looking_around_does_not_join(api, show):
    with main.pool.connection() as db:
        other = db.execute("SELECT id FROM shows WHERE id <> %s AND starts_at > now() + interval '1 hour' LIMIT 1", (show,)).fetchone()["id"]
    for n in range(3):
        stand_in(api, show, buyer(n))
    assert stand_in(api, other, buyer(9)) == {"waiting": None}
    signed_out = api.post(f"/api/shows/{show}/line")
    assert (signed_out.status_code, signed_out.json()) == (200, {"waiting": None})
    with main.pool.connection() as db:
        assert db.execute("SELECT count(*) AS n FROM line WHERE show_id = %s", (show,)).fetchone()["n"] == 3
    assert api.post("/api/shows/999999999/line", headers=buyer(10)).status_code == 404


def test_a_show_somebody_looked_at_can_still_be_replaced(api, show):
    stand_in(api, show, buyer(1))
    with main.pool.connection() as db:
        assert db.execute("DELETE FROM shows WHERE id = %s RETURNING id", (show,)).fetchone()


def test_a_crowd_larger_than_the_connections_still_gets_answers(api, show):
    """Each request needs a thread and a connection. Taken in the wrong order, the ones with a connection wait for the ones with a thread."""
    people = [buyer(n) for n in range(150)]
    began = time.monotonic()
    with ThreadPoolExecutor(150) as crowd:
        codes = list(crowd.map(lambda p: api.get(f"/api/shows/{show}/seats", headers=p).status_code, people))
    assert set(codes) == {200} and time.monotonic() - began < 10
