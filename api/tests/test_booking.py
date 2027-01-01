"""The booking rules in docs/design.md, each checked against a real Postgres."""
import hashlib
import hmac
import json
import re
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest

import auth
import main
import pay

SECRET = "webhook-secret"


@pytest.fixture
def show(api):
    with main.pool.connection() as db:
        main.catalogue.add_shows(db, main.today())
        return db.execute(
            """SELECT s.id FROM shows s JOIN venues v ON v.slug = s.venue
               WHERE v.model = 'cinema' AND s.model IS NULL AND s.starts_at > now() + interval '1 hour' ORDER BY s.id LIMIT 1""").fetchone()["id"]


class Calls(list):
    """Everything asked of Razorpay, and the payments it would tell us about."""
    def __init__(self):
        self.payments = {}


@pytest.fixture(autouse=True)
def razorpay(monkeypatch):
    """Stands in for Razorpay's servers and keeps every call made to them."""
    calls = Calls()

    def call(path, body=None, **headers):
        if body is None:
            return calls.payments[path.removeprefix("payments/")]
        calls.append(path)
        return {"id": f"order_{len(calls)}"} if path == "orders" else {"id": "rfnd_1"}

    monkeypatch.setattr(pay, "call", call)
    monkeypatch.setattr(pay, "KEY_ID", "rzp_test_key")
    monkeypatch.setattr(pay, "KEY_SECRET", "key-secret")
    monkeypatch.setattr(pay, "WEBHOOK_SECRET", SECRET)
    return calls


def buyer(n=0):
    """A signed-in person, as request headers."""
    with main.pool.connection() as db:
        uid = db.execute("INSERT INTO users (name, email) VALUES (%s, %s) RETURNING id", (f"Buyer {n}", f"b{n}@example.com")).fetchone()["id"]
        return {"cookie": f"{main.COOKIE}={auth.open_session(db, uid)}"}


def hold(api, show, who, *seats):
    return api.post(f"/api/shows/{show}/hold", json={"seats": seats}, headers=who)


def taken(api, show, who=None):
    return set(api.get(f"/api/shows/{show}/seats", headers=who or {}).json()["taken"])


def lapse():
    """Five minutes pass, and nothing has cleaned up."""
    with main.pool.connection() as db:
        db.execute("UPDATE show_seats SET held_until = now() - interval '1 second' WHERE held_until IS NOT NULL")
        db.execute("UPDATE orders SET expires_at = now() - interval '1 second'")


def start_paying(api, who, order):
    return api.post(f"/api/orders/{order}/pay", headers=who).json()["order_id"]


def webhook(api, razorpay_order, rupees, payment="pay_00000001", event="payment.captured", secret=SECRET):
    body = json.dumps({"event": event, "payload": {"payment": {"entity": {
        "id": payment, "order_id": razorpay_order, "amount": rupees * 100, "currency": "INR", "status": "captured"}}}}).encode()
    return api.post("/api/razorpay/webhook", content=body, headers={
        "content-type": "application/json", "x-razorpay-signature": hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()})


def state(api, who, order):
    return api.get(f"/api/orders/{order}", headers=who).json()["state"]


def buy(api, show, who, *seats, payment="pay_00000001"):
    o = hold(api, show, who, *seats).json()
    assert webhook(api, start_paying(api, who, o["id"]), o["amount"], payment).status_code == 200
    return o["id"]


# ---- Holding ---------------------------------------------------------------

def rush(api, show, asks):
    """Everyone presses the button at the same moment."""
    people = [buyer(i) for i in range(len(asks))]
    gate = Barrier(len(asks))

    def go(i):
        gate.wait()
        return hold(api, show, people[i], *asks[i])

    with ThreadPoolExecutor(len(asks)) as pool:
        return list(pool.map(go, range(len(asks))))


def test_many_buyers_grab_one_seat_and_exactly_one_gets_it(api, show):
    codes = [r.status_code for r in rush(api, show, [["H11"]] * 40)]
    assert codes.count(201) == 1 and codes.count(409) == 39
    assert taken(api, show) == {"H11"}


def test_overlapping_groups_never_share_a_seat(api, show):
    row = [f"H{n}" for n in range(1, 13)]
    asks = [[row[(i + k) % 12] for k in (range(4) if i % 2 else reversed(range(4)))] for i in range(36)]
    got = rush(api, show, asks)
    assert {r.status_code for r in got} == {201, 409}
    sold = [s for r in got if r.status_code == 201 for s in r.json()["seats"]]
    assert len(sold) == len(set(sold)) and set(sold) == taken(api, show)


def test_every_seat_or_none(api, show):
    a, b = buyer(1), buyer(2)
    assert hold(api, show, a, "H11").status_code == 201
    r = hold(api, show, b, "H9", "H10", "H11", "H12")
    assert r.status_code == 409 and "H11" in r.json()["detail"]
    assert taken(api, show) == {"H11"}, "a failed hold must leave the other three free"


def test_the_price_comes_from_the_hall(api, show):
    r = hold(api, show, buyer(), "A1", "H11", "L2").json()
    assert r["amount"] == 180 + 280 + 520 and 295 < r["expires_in"] <= 300


def test_bad_requests_hold_nothing(api, show):
    who = buyer()
    assert hold(api, show, {}, "H11").status_code == 401
    for bad in ([], [f"H{n}" for n in range(1, 12)], ["H1", "H1"], ["Z99"]):
        assert hold(api, show, who, *bad).status_code == 422
    assert hold(api, 999999999, who, "H1").status_code == 404
    with main.pool.connection() as db:
        early = db.execute(
            "INSERT INTO shows (event, venue, starts_at, format, price_from, on_sale_at) VALUES ('carrom', 'urvashi-lalbagh-road-bengaluru', now() + interval '3 days', '2D', 180, now() + interval '1 day') RETURNING id").fetchone()["id"]
        past = db.execute(
            "INSERT INTO shows (event, venue, starts_at, format, price_from) VALUES ('carrom', 'urvashi-lalbagh-road-bengaluru', now() - interval '1 minute', '2D', 180) RETURNING id").fetchone()["id"]
    assert hold(api, early, who, "H1").status_code == 409
    assert hold(api, past, who, "H1").status_code == 409
    assert taken(api, show) == set()


def test_an_expired_hold_can_be_taken_at_once(api, show):
    a, b = buyer(1), buyer(2)
    old = hold(api, show, a, "H11").json()["id"]
    lapse()
    assert taken(api, show) == set() and state(api, a, old) == "expired"
    assert api.post(f"/api/orders/{old}/pay", headers=a).status_code == 409
    assert hold(api, show, b, "H11").status_code == 201


def test_ten_seats_per_account_per_show(api, show):
    a, b = buyer(1), buyer(2)
    assert hold(api, show, b, *[f"G{n}" for n in range(1, 11)]).status_code == 201
    buy(api, show, a, *[f"H{n}" for n in range(1, 9)])
    assert hold(api, show, a, "H9", "H10", "H11").status_code == 409
    assert hold(api, show, a, "H9", "H10").status_code == 201


def test_a_new_hold_replaces_the_old_one_and_a_failed_one_keeps_it(api, show):
    a, b = buyer(1), buyer(2)
    first = hold(api, show, a, "H1", "H2").json()
    assert hold(api, show, a, "H2", "H1").json()["id"] == first["id"], "asking again must not buy more time"
    hold(api, show, b, "H9")
    assert hold(api, show, a, "H2", "H9").status_code == 409
    assert taken(api, show) == {"H1", "H2", "H9"}
    assert hold(api, show, a, "H2", "H3").status_code == 201
    assert taken(api, show) == {"H2", "H3", "H9"}


def test_letting_go_and_coming_back(api, show):
    a, b = buyer(1), buyer(2)
    o = hold(api, show, a, "H1").json()
    mine = api.get(f"/api/shows/{show}/seats", headers=a).json()
    assert mine["order"]["id"] == o["id"] and mine["taken"] == []
    assert api.delete(f"/api/orders/{o['id']}", headers=b).status_code == 404
    assert api.get(f"/api/orders/{o['id']}", headers=b).status_code == 404
    assert api.delete(f"/api/orders/{o['id']}", headers=a).status_code == 204
    assert taken(api, show) == set() and state(api, a, o["id"]) == "released"


# ---- Paying ----------------------------------------------------------------

def test_only_a_signed_webhook_confirms(api, show):
    a = buyer()
    o = hold(api, show, a, "H11").json()
    rz = start_paying(api, a, o["id"])
    assert start_paying(api, a, o["id"]) == rz, "pressing Pay twice is still one order"
    assert webhook(api, rz, 280, secret="guess").status_code == 400
    assert api.post("/api/razorpay/webhook", content=b"{}").status_code == 400
    assert state(api, a, o["id"]) == "held"
    assert webhook(api, rz, 280).status_code == 200
    assert state(api, a, o["id"]) == "paid"
    lapse()
    assert taken(api, show) == {"H11"}, "a sold seat never expires"
    assert api.delete(f"/api/orders/{o['id']}", headers=a).status_code == 409


def confirm(api, who, order, razorpay_order, payment="pay_00000001", secret="key-secret"):
    """What the browser sends on after Razorpay's pay box closes."""
    return api.post(f"/api/orders/{order}/confirm", headers=who, json={
        "payment": payment, "signature": hmac.new(secret.encode(), f"{razorpay_order}|{payment}".encode(), hashlib.sha256).hexdigest()})


def test_the_pay_box_confirms_without_a_webhook(api, show, razorpay):
    """On your own machine Razorpay's webhook can't reach the API, so the buyer's browser brings the signed answer."""
    a, b = buyer(1), buyer(2)
    o = hold(api, show, a, "H11").json()
    rz = start_paying(api, a, o["id"])
    entity = razorpay.payments["pay_00000001"] = {"id": "pay_00000001", "order_id": rz, "amount": 28000, "currency": "INR", "status": "authorized"}
    assert confirm(api, a, o["id"], rz, secret="guess").status_code == 400
    assert confirm(api, b, o["id"], rz).status_code == 404, "only the buyer's own order"
    assert confirm(api, a, o["id"], rz).json()["state"] == "held", "not captured yet, so ask again"
    entity["status"] = "captured"
    assert confirm(api, a, o["id"], rz).json()["state"] == "paid"
    assert webhook(api, rz, 280).status_code == 200 and confirm(api, a, o["id"], rz).json()["state"] == "paid"
    assert len(api.get(f"/api/orders/{o['id']}", headers=a).json()["tickets"]) == 1 and razorpay == ["orders"]


def test_a_payment_for_another_order_confirms_nothing(api, show, razorpay):
    a = buyer()
    o = hold(api, show, a, "H11").json()
    rz = start_paying(api, a, o["id"])
    razorpay.payments["pay_00000001"] = {"id": "pay_00000001", "order_id": "order_other", "amount": 28000, "currency": "INR", "status": "captured"}
    assert confirm(api, a, o["id"], rz).status_code == 400 and state(api, a, o["id"]) == "held"


def test_without_a_key_secret_nothing_confirms(api, show, monkeypatch):
    a = buyer()
    o = hold(api, show, a, "H11").json()
    rz = start_paying(api, a, o["id"])
    monkeypatch.setattr(pay, "KEY_SECRET", "")
    assert confirm(api, a, o["id"], rz, secret="").status_code == 400


def test_repeated_webhooks_change_nothing(api, show, razorpay):
    a = buyer()
    oid = buy(api, show, a, "H11", "H12")
    before = api.get(f"/api/orders/{oid}", headers=a).json()
    with main.pool.connection() as db:
        rz = db.execute("SELECT razorpay_order FROM orders").fetchone()["razorpay_order"]
    with ThreadPoolExecutor(8) as pool:
        got = list(pool.map(lambda i: webhook(api, rz, 560, event=["payment.captured", "order.paid"][i % 2]).status_code, range(8)))
    assert set(got) == {200} and api.get(f"/api/orders/{oid}", headers=a).json() == before
    assert len(before["tickets"]) == 2 and razorpay == ["orders"]


def test_late_payment_keeps_the_seat_if_it_is_still_free(api, show):
    a = buyer()
    o = hold(api, show, a, "H11").json()
    rz = start_paying(api, a, o["id"])
    lapse()
    webhook(api, rz, 280)
    assert state(api, a, o["id"]) == "paid" and taken(api, show, a) == {"H11"}


def test_late_payment_is_refunded_if_any_seat_is_gone(api, show, razorpay):
    a, b = buyer(1), buyer(2)
    o = hold(api, show, a, "H11", "H12").json()
    rz = start_paying(api, a, o["id"])
    lapse()
    hold(api, show, b, "H12")
    assert webhook(api, rz, 560).status_code == 200
    assert state(api, a, o["id"]) == "refunded" and razorpay[-1] == "payments/pay_00000001/refund"
    assert taken(api, show) == {"H12"}, "the refunded buyer must not keep H11"
    webhook(api, rz, 560)
    assert len(razorpay) == 2, "refunded once"


def test_a_failed_refund_is_tried_again(api, show, monkeypatch):
    a, b = buyer(1), buyer(2)
    o = hold(api, show, a, "H11").json()
    rz = start_paying(api, a, o["id"])
    lapse()
    hold(api, show, b, "H11")
    ok = pay.call

    def down(*_, **__):
        raise pay.Unreachable("down")

    monkeypatch.setattr(pay, "call", down)
    assert webhook(api, rz, 280).status_code == 502, "so that Razorpay sends it again"
    assert state(api, a, o["id"]) == "refund_due"
    monkeypatch.setattr(pay, "call", ok)
    assert webhook(api, rz, 280).status_code == 200 and state(api, a, o["id"]) == "refunded"


def test_the_wrong_amount_is_refunded(api, show, razorpay):
    a = buyer()
    o = hold(api, show, a, "H11").json()
    webhook(api, start_paying(api, a, o["id"]), 1)
    assert state(api, a, o["id"]) == "refunded" and taken(api, show) == set()


def test_payments_for_something_else_are_ignored(api):
    assert webhook(api, "order_elsewhere", 100).status_code == 200


# ---- Payments nobody told us about ------------------------------------------

def lost(razorpay, razorpay_order, *states, rupees=280):
    """Payments Razorpay took for this order, though its webhook and the buyer's browser both stayed silent."""
    razorpay.payments[f"orders/{razorpay_order}/payments"] = {"items": [
        {"id": f"pay_0000000{i}", "order_id": razorpay_order, "amount": rupees * 100, "currency": "INR", "status": s} for i, s in enumerate(states, 1)]}


def test_a_payment_nobody_told_us_about_is_found(api, show, razorpay):
    a = buyer()
    o = hold(api, show, a, "H11").json()
    rz = start_paying(api, a, o["id"])
    lost(razorpay, rz, "failed", "authorized")
    main.find_payments()
    assert state(api, a, o["id"]) == "held", "nothing was taken yet"
    lost(razorpay, rz, "failed", "captured")
    lapse()
    main.find_payments()
    main.find_payments()
    assert state(api, a, o["id"]) == "paid" and taken(api, show, a) == {"H11"}
    assert len(api.get(f"/api/orders/{o['id']}", headers=a).json()["tickets"]) == 1


def test_a_found_payment_is_refunded_if_the_seat_is_gone(api, show, razorpay):
    a, b = buyer(1), buyer(2)
    o = hold(api, show, a, "H11").json()
    lost(razorpay, start_paying(api, a, o["id"]), "captured")
    lapse()
    hold(api, show, b, "H11")
    main.find_payments()
    assert state(api, a, o["id"]) == "refunded" and razorpay[-1] == "payments/pay_00000001/refund"


def test_one_order_razorpay_cant_find_doesnt_stop_the_rest(api, show, razorpay, monkeypatch):
    a, b = buyer(1), buyer(2)
    first, second = hold(api, show, a, "H11").json(), hold(api, show, b, "H12").json()
    lost(razorpay, start_paying(api, a, first["id"]), "captured")
    bad, ok = start_paying(api, b, second["id"]), pay.call

    def call(path, *a, **k):
        if bad in path:
            raise pay.Unreachable("no such order")
        return ok(path, *a, **k)

    monkeypatch.setattr(pay, "call", call)
    main.find_payments()
    assert state(api, a, first["id"]) == "paid" and state(api, b, second["id"]) == "held"


def test_an_unpaid_order_is_asked_about_until_an_hour_has_passed(api, show, razorpay, monkeypatch):
    a, asked, ok = buyer(), [], pay.call
    monkeypatch.setattr(pay, "call", lambda path, *a, **k: asked.append(path) or ok(path, *a, **k))
    hold(api, show, buyer(1), "H1")
    o = hold(api, show, a, "H11").json()
    lost(razorpay, start_paying(api, a, o["id"]))
    asked.clear()
    main.find_payments()
    main.find_payments()
    assert len(asked) == 2, "and never about an order whose buyer didn't press Pay"
    with main.pool.connection() as db:
        db.execute("UPDATE orders SET created_at = created_at - interval '2 days', checked_at = checked_at - interval '2 days'")
    # The site was asleep all that time, so it still owes this order one last look.
    main.find_payments()
    main.find_payments()
    assert len(asked) == 3


# ---- Cancelling ------------------------------------------------------------

def starts_in(show, minutes):
    with main.pool.connection() as db:
        db.execute("UPDATE shows SET starts_at = now() + %s * interval '1 minute' WHERE id = %s", (minutes, show))


@pytest.fixture
def later(api, show):
    """A show far enough off to cancel, put back afterwards."""
    with main.pool.connection() as db:
        at = db.execute("SELECT starts_at FROM shows WHERE id = %s", (show,)).fetchone()["starts_at"]
    starts_in(show, 121)
    yield show
    with main.pool.connection() as db:
        db.execute("UPDATE shows SET starts_at = %s WHERE id = %s", (at, show))


def cancel(api, who, order):
    return api.post(f"/api/orders/{order}/cancel", headers=who)


def the_door():
    who = buyer("door")
    with main.pool.connection() as db:
        db.execute("UPDATE users SET staff = true WHERE email = 'bdoor@example.com'")
    return who


def test_cancelling_sends_the_money_back_and_frees_the_seats(api, later, razorpay):
    a, b = buyer(1), buyer(2)
    oid = buy(api, later, a, "H11", "H12")
    assert api.get("/api/orders", headers=a).json()[0]["cancel_until"]
    r = cancel(api, a, oid)
    assert r.status_code == 200 and r.json() == {"state": "refunded"}
    assert razorpay == ["orders", "payments/pay_00000001/refund"]
    assert taken(api, later) == set()
    listed = api.get("/api/orders", headers=a).json()[0]
    assert listed["cancelled"] and listed["cancel_until"] is None
    assert hold(api, later, b, "H11").status_code == 201
    assert cancel(api, a, oid).json() == {"state": "refunded"} and len(razorpay) == 2, "pressing twice refunds once"
    assert taken(api, later) == {"H11"}, "and leaves the next buyer alone"


def test_cancelling_closes_two_hours_before(api, later, razorpay):
    a = buyer()
    oid = buy(api, later, a, "H11")
    starts_in(later, 119)
    assert api.get("/api/orders", headers=a).json()[0]["cancel_until"] is None
    r = cancel(api, a, oid)
    assert r.status_code == 409 and "two hours" in r.json()["detail"]
    assert state(api, a, oid) == "paid" and taken(api, later) == {"H11"} and razorpay == ["orders"]


def test_only_your_own_paid_booking_can_be_cancelled(api, later, razorpay):
    a, b = buyer(1), buyer(2)
    oid = buy(api, later, a, "H11")
    assert cancel(api, b, oid).status_code == 404 and cancel(api, {}, oid).status_code == 401
    held = hold(api, later, b, "H12").json()["id"]
    assert cancel(api, b, held).status_code == 409
    assert taken(api, later) == {"H11", "H12"} and "payments/pay_00000001/refund" not in razorpay


def test_a_used_ticket_stops_the_whole_booking_being_cancelled(api, later, razorpay):
    a, door = buyer(1), the_door()
    oid = buy(api, later, a, "H11", "H12")
    token = api.get("/api/orders", headers=a).json()[0]["tickets"][0]["token"]
    assert api.post(f"/api/door/{token}", headers=door).status_code == 200
    assert api.get("/api/orders", headers=a).json()[0]["cancel_until"] is None
    assert cancel(api, a, oid).status_code == 409
    other = api.get("/api/orders", headers=a).json()[0]["tickets"][1]["token"]
    assert api.post(f"/api/door/{other}", headers=door).status_code == 200, "the refused cancel must leave the other ticket good"
    assert razorpay == ["orders"]


def test_a_cancelled_ticket_is_turned_away_at_the_door(api, later):
    a, door = buyer(1), the_door()
    oid = buy(api, later, a, "H11")
    token = api.get("/api/orders", headers=a).json()[0]["tickets"][0]["token"]
    assert api.get(f"/api/door/{token}", headers=door).json()["cancelled"] is False
    cancel(api, a, oid)
    assert api.get(f"/api/door/{token}", headers=door).json()["cancelled"] is True
    r = api.post(f"/api/door/{token}", headers=door)
    assert r.status_code == 409 and "cancelled" in r.json()["detail"]


def test_a_ticket_is_never_both_used_and_refunded(api, later):
    a, door = buyer(1), the_door()
    for i in range(12):
        oid = buy(api, later, a, "H11", payment=f"pay_{i}")
        token = next(o for o in api.get("/api/orders", headers=a).json() if o["id"] == oid)["tickets"][0]["token"]
        gate = Barrier(2)

        def go(ask):
            gate.wait()
            return ask().status_code

        with ThreadPoolExecutor(2) as pool:
            got = list(pool.map(go, [lambda: cancel(api, a, oid), lambda: api.post(f"/api/door/{token}", headers=door)]))
        assert sorted(got) == [200, 409]
        if got[1] == 200:
            break


def test_a_refund_razorpay_missed_is_sent_later(api, later, monkeypatch, razorpay):
    a = buyer()
    oid = buy(api, later, a, "H11")
    ok = pay.call

    def down(*_, **__):
        raise pay.Unreachable("down")

    monkeypatch.setattr(pay, "call", down)
    assert cancel(api, a, oid).json() == {"state": "refund_due"}, "cancelled all the same"
    assert taken(api, later) == set()
    main.send_refunds()
    assert state(api, a, oid) == "refund_due"
    monkeypatch.setattr(pay, "call", ok)
    main.send_refunds()
    assert state(api, a, oid) == "refunded"
    main.send_refunds()
    assert razorpay.count("payments/pay_00000001/refund") == 1


def test_a_second_payment_after_cancelling_goes_back_too(api, later, razorpay):
    """Two pay boxes open at once: the second payment must not bring a cancelled booking back."""
    a = buyer()
    o = hold(api, later, a, "H11").json()
    rz = start_paying(api, a, o["id"])
    webhook(api, rz, 280)
    cancel(api, a, o["id"])
    assert webhook(api, rz, 280, payment="pay_00000002").status_code == 200
    assert state(api, a, o["id"]) == "refunded" and taken(api, later) == set()
    assert razorpay[-1] == "payments/pay_00000002/refund"
    assert webhook(api, rz, 280).status_code == 200 and len(razorpay) == 3, "Razorpay repeating itself changes nothing"


# ---- Deleting an account ---------------------------------------------------

def person(n=1):
    with main.pool.connection() as db:
        return db.execute("SELECT * FROM users WHERE id = (SELECT min(id) FROM users) + %s", (n - 1,)).fetchone()


def test_deleting_an_account_forgets_who_it_was_but_keeps_what_was_paid(api, later):
    a = buyer(1)
    with main.pool.connection() as db:
        db.execute("UPDATE users SET auth_id = gen_random_uuid(), city = 'delhi', staff = true")
    oid = buy(api, later, a, "H11")
    starts_in(later, -200)
    r = api.delete("/api/me", headers=a)
    assert r.status_code == 204 and main.COOKIE in r.headers["set-cookie"]
    assert api.get("/api/me", headers=a).json() is None, "signed out everywhere"
    p = person()
    assert (p["name"], p["email"], p["auth_id"], p["city"], p["staff"]) == ("Deleted account", "", None, None, False)
    with main.pool.connection() as db:
        kept = db.execute("SELECT o.state, p.amount_paise FROM orders o JOIN payments p ON p.order_id = o.id WHERE o.id = %s", (oid,)).fetchone()
    assert kept == {"state": "paid", "amount_paise": 28000}
    assert api.delete("/api/me").status_code == 401


def test_tickets_still_to_come_stop_an_account_being_deleted(api, later):
    a = buyer(1)
    oid = buy(api, later, a, "H11")
    r = api.delete("/api/me", headers=a)
    assert r.status_code == 409 and "Cancel" in r.json()["detail"]
    assert person()["email"] == "b1@example.com" and api.get("/api/me", headers=a).json()
    cancel(api, a, oid)
    assert api.delete("/api/me", headers=a).status_code == 204


def test_a_payment_that_lands_after_deleting_is_sent_back(api, show, razorpay):
    a = buyer(1)
    o = hold(api, show, a, "H11").json()
    rz = start_paying(api, a, o["id"])
    assert api.delete("/api/me", headers=a).status_code == 204
    assert taken(api, show) == set(), "what they were holding is free at once"
    assert webhook(api, rz, 280).status_code == 200
    assert taken(api, show) == set() and razorpay[-1] == "payments/pay_00000001/refund"


def test_deleting_one_account_leaves_everyone_else_alone(api, show):
    a, b, c = buyer(1), buyer(2), buyer(3)
    hold(api, show, b, "H11")
    assert [api.delete("/api/me", headers=who).status_code for who in (a, c)] == [204, 204], "two deleted accounts can sit side by side"
    assert api.get("/api/me", headers=b).json()["email"] == "b2@example.com" and taken(api, show) == {"H11"}


# ---- Tickets ---------------------------------------------------------------

def test_a_ticket_works_once(api, show):
    a, door = buyer(1), buyer(2)
    oid = buy(api, show, a, "H11")
    with main.pool.connection() as db:
        db.execute("UPDATE users SET staff = true WHERE email = 'b2@example.com'")
    listed = api.get("/api/orders", headers=a).json()
    assert [o["id"] for o in listed] == [oid] and listed[0]["title"]
    token = listed[0]["tickets"][0]["token"]
    svg = api.get(f"/api/tickets/{token}.svg", headers=a)
    assert svg.status_code == 200 and "<svg" in svg.text
    assert api.post(f"/api/door/{token}", headers=a).status_code == 403, "buyers can't check tickets"
    assert api.get(f"/api/door/{token}", headers=door).json()["seat"] == "H11"
    with ThreadPoolExecutor(8) as pool:
        codes = list(pool.map(lambda _: api.post(f"/api/door/{token}", headers=door).status_code, range(8)))
    assert sorted(codes) == [200] + [409] * 7
    ticket, sig = token.split(".")
    for forged in (f"{int(ticket) + 1}.{sig}", f"{ticket}.{'A' * len(sig)}", ticket, "x.y"):
        assert api.get(f"/api/door/{forged}", headers=door).status_code == 404
    assert re.fullmatch(r"[\w.-]+", token)


def test_the_seat_list_is_shared_for_a_moment_but_your_own_seats_are_always_right(api, show, monkeypatch):
    main.lists.clear()
    monkeypatch.setattr(main, "FRESH", 60)
    first, second, third = buyer(1), buyer(2), buyer(3)
    hold(api, show, first, "A1")
    assert taken(api, show, third) == {"A1"}
    hold(api, show, second, "A2")
    assert taken(api, show, third) == {"A1"}, "the list is less than a minute old"
    mine = api.get(f"/api/shows/{show}/seats", headers=first).json()
    assert mine["taken"] == [] and mine["order"]["seats"] == ["A1"]
    assert api.get(f"/api/shows/{show}/seats", headers=second).json()["order"]["seats"] == ["A2"]
    monkeypatch.setattr(main, "FRESH", 0)
    assert taken(api, show, third) == {"A1", "A2"}


def test_nobody_keeps_seats_for_ever_by_holding_them_again_and_again(api, show):
    asha, ravi = buyer(1), buyer(2)
    for _ in range(main.booking.MAX_HOLDS):
        assert hold(api, show, asha, "A1").status_code == 201
        # Asking again for seats you already hold isn't another go.
        assert hold(api, show, asha, "A1").status_code == 201
        lapse()
    r = hold(api, show, asha, "A1")
    assert r.status_code == 409 and re.search(r"Try again after \d+:\d\d [ap]m", r.json()["detail"])
    # In any show, but only for the person who did it.
    with main.pool.connection() as db:
        other = db.execute("SELECT s.id FROM shows s JOIN venues v ON v.slug = s.venue WHERE v.model = 'cinema' AND s.model IS NULL AND s.starts_at > now() + interval '1 hour' AND s.id <> %s LIMIT 1", (show,)).fetchone()["id"]
    assert hold(api, other, asha, "A1").status_code == 409
    assert hold(api, show, ravi, "A1").status_code == 201
    # An hour later they may try again.
    with main.pool.connection() as db:
        db.execute("UPDATE orders SET created_at = created_at - interval '1 hour'")
    assert hold(api, show, asha, "A2").status_code == 201


def test_refused_swap_keeps_the_seats_you_had(api, show):
    who = buyer()
    for n in range(main.booking.MAX_HOLDS):
        assert hold(api, show, who, f"B{n + 1}").status_code == 201
    assert hold(api, show, who, "C1").status_code == 409
    assert taken(api, show) == {f"B{main.booking.MAX_HOLDS}"}


def test_paying_gives_you_your_goes_back(api, show):
    who = buyer()
    for n in range(main.booking.MAX_HOLDS + 1):
        order = hold(api, show, who, f"D{n + 1}")
        assert order.status_code == 201
        with main.pool.connection() as db:
            db.execute("UPDATE orders SET state = 'paid' WHERE id = %s", (order.json()["id"],))
            db.execute("UPDATE show_seats SET held_until = NULL WHERE order_id = %s", (order.json()["id"],))
