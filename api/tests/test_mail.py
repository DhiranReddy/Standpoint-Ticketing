"""The two emails, sent to a stand-in for Resend that runs here."""
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread

import pytest
from test_booking import buy, buyer, cancel, hold, lapse, later, razorpay, show, start_paying, state, webhook  # noqa: F401

import auth
import mail
import main


@pytest.fixture(autouse=True)
def resend(monkeypatch):
    """Keeps every email it takes. Set .says to make it refuse."""
    class Resend(BaseHTTPRequestHandler):
        def do_POST(self):
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            server.tries += 1
            code, name = server.says
            if code == 200:
                server.sent.append({"body": body, "headers": self.headers, "path": self.path})
            self.send_response(code)
            self.end_headers()
            self.wfile.write(json.dumps({"id": "1", "name": name}).encode())

        def log_message(self, *_):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Resend)
    server.sent, server.tries, server.says = [], 0, (200, "")
    Thread(target=server.serve_forever, daemon=True).start()
    monkeypatch.setattr(mail, "API", f"http://127.0.0.1:{server.server_port}")
    monkeypatch.setattr(mail, "KEY", "re_test")
    yield server
    server.shutdown()
    server.server_close()


def proven(n=0):
    """Somebody whose email the auth service has checked."""
    who = buyer(n)
    with main.pool.connection() as db:
        db.execute("UPDATE users SET email_proven = true WHERE email = %s", (f"b{n}@example.com",))
    return who


def test_paying_sends_the_seats_the_time_and_a_link_but_no_entry_code(api, later, resend):
    with main.pool.connection() as db:
        db.execute("UPDATE shows SET starts_at = date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata' + interval '2 days 19 hours 5 minutes' WHERE id = %s", (later,))
    a = proven()
    oid = buy(api, later, a, "H11", "H12")
    [email] = resend.sent
    body = email["body"]
    assert email["path"] == "/emails" and email["headers"]["Authorization"] == "Bearer re_test"
    assert email["headers"]["User-Agent"] == "Standpoint", "Resend refuses callers without a name"
    assert email["headers"]["Idempotency-Key"] == f"paid/{oid}"
    assert body["to"] == ["b0@example.com"] and body["from"] == mail.FROM
    order = api.get("/api/orders", headers=a).json()[0]
    assert order["title"] in body["subject"]
    for text in (body["text"], body["html"]):
        assert "H11" in text and "H12" in text and "Gold" in text and "7:05 pm" in text and "₹560" in text
        text = text.replace("&amp;", "&")
        assert f"{main.SITE_URL}/tickets" in text
        assert "https://calendar.google.com/calendar/render" in text and "https://www.google.com/maps/search/" in text
        assert "cancel until 5:05 pm" in text, "two hours before the start"
        for t in order["tickets"]:
            assert t["token"] not in text and t["token"].split(".")[1] not in text


def test_a_booking_too_late_to_cancel_isnt_told_it_can_be(api, later, resend):
    with main.pool.connection() as db:
        db.execute("UPDATE shows SET starts_at = now() + interval '90 minutes' WHERE id = %s", (later,))
    buy(api, later, proven(), "H11")
    assert "cancel until" not in resend.sent[0]["body"]["text"] + resend.sent[0]["body"]["html"]


def test_cancelling_sends_one_more(api, later, resend):
    a = proven()
    oid = buy(api, later, a, "H11")
    assert cancel(api, a, oid).status_code == 200 and cancel(api, a, oid).status_code == 200
    assert [e["headers"]["Idempotency-Key"] for e in resend.sent] == [f"paid/{oid}", f"cancelled/{oid}"]
    assert "cancelled" in resend.sent[1]["body"]["subject"].lower() and "₹280" in resend.sent[1]["body"]["text"]


def test_hearing_about_a_payment_twice_sends_one_email(api, show, resend):
    a = proven()
    o = hold(api, show, a, "H11").json()
    rz = start_paying(api, a, o["id"])
    for event in ("payment.captured", "order.paid"):
        assert webhook(api, rz, 280, event=event).status_code == 200
    main.send_emails()
    assert len(resend.sent) == 1


def test_without_a_key_nothing_is_sent_then_or_later(api, show, resend, monkeypatch):
    monkeypatch.setattr(mail, "KEY", "")
    buy(api, show, proven(), "H11")
    monkeypatch.setattr(mail, "KEY", "re_test")
    main.send_emails()
    assert resend.tries == 0, "old bookings aren't written to when the emails are switched on"


@pytest.mark.parametrize("trouble", [(500, "application_error"), (429, "daily_quota_exceeded"), (401, "validation_error"), (403, "validation_error"), (409, "concurrent_idempotent_requests")])
def test_when_resend_cant_send_the_booking_stands_and_the_email_goes_later(api, show, resend, trouble):
    resend.says = trouble
    a = proven()
    oid = buy(api, show, a, "H11")
    assert state(api, a, oid) == "paid" and resend.tries == 1 and not resend.sent
    resend.says = (200, "")
    main.send_emails()
    main.send_emails()
    assert len(resend.sent) == 1


def test_resend_not_answering_at_all_doesnt_stop_a_booking(api, show, monkeypatch):
    monkeypatch.setattr(mail, "API", "http://127.0.0.1:1")
    a = proven()
    assert state(api, a, buy(api, show, a, "H11")) == "paid"


def test_an_email_resend_will_never_take_is_given_up_and_the_next_one_goes(api, show, resend):
    resend.says = (422, "validation_error")
    buy(api, show, proven(1), "H11")
    resend.says = (200, "")
    buy(api, show, proven(2), "H12", payment="pay_00000002")
    main.send_emails()
    assert [e["body"]["to"] for e in resend.sent] == [["b2@example.com"]]


def test_an_email_older_than_resends_memory_is_dropped(api, show, resend):
    """Resend forgets what it sent after a day, so a later try could send the same thing twice."""
    resend.says = (500, "")
    buy(api, show, proven(), "H11")
    with main.pool.connection() as db:
        db.execute("UPDATE emails SET created_at = now() - interval '24 hours'")
    resend.says = (200, "")
    main.send_emails()
    assert not resend.sent


def test_a_booking_cancelled_before_its_email_went_only_gets_the_cancellation(api, later, resend):
    resend.says = (500, "")
    a = proven()
    oid = buy(api, later, a, "H11")
    resend.says = (200, "")
    cancel(api, a, oid)
    assert [e["headers"]["Idempotency-Key"] for e in resend.sent] == [f"cancelled/{oid}"]


def test_only_a_proven_address_is_written_to(api, show, resend):
    buy(api, show, buyer(), "H11")
    assert resend.tries == 0


def test_a_deleted_account_gets_nothing_more(api, later, resend):
    a = proven()
    oid = buy(api, later, a, "H11")
    resend.says = (500, "")
    cancel(api, a, oid)
    assert api.delete("/api/me", headers=a).status_code == 204
    resend.says = (200, "")
    main.send_emails()
    assert len(resend.sent) == 1


def test_signing_in_records_whether_the_address_is_proven(api):
    person = {"id": "0a0a0a0a-0000-4000-8000-000000000009", "email": "p@example.com", "name": "P"}
    with main.pool.connection() as db:
        for is_proven in (False, True, False):
            auth.account(db, person | {"email_verified": is_proven})
            assert db.execute("SELECT email_proven FROM users").fetchone()["email_proven"] is is_proven


def test_money_back_without_tickets_isnt_called_a_cancellation(api, show, resend):
    a, b = proven(1), proven(2)
    o = hold(api, show, a, "H11").json()
    rz = start_paying(api, a, o["id"])
    lapse()
    hold(api, show, b, "H11")
    webhook(api, rz, 280)
    assert state(api, a, o["id"]) == "refunded" and resend.tries == 0


def test_a_title_cant_put_html_in_the_email(api, show, resend):
    with main.pool.connection() as db:
        slug = db.execute("SELECT event FROM shows WHERE id = %s", (show,)).fetchone()["event"]
        old = db.execute("SELECT title FROM events WHERE slug = %s", (slug,)).fetchone()["title"]
        db.execute("UPDATE events SET title = '<b>Me & You</b>' WHERE slug = %s", (slug,))
    try:
        buy(api, show, proven(), "H11")
    finally:
        with main.pool.connection() as db:
            db.execute("UPDATE events SET title = %s WHERE slug = %s", (old, slug))
    assert "&lt;b&gt;Me &amp; You" in resend.sent[0]["body"]["html"] and "<b>Me" not in resend.sent[0]["body"]["html"]


def test_a_stadium_seat_says_its_stand_and_block():
    assert mail.seat_name("WS-5-J15", "West Stand") == ("J15", "West Stand, block 5")
    assert mail.seat_name("L4", "Recliner") == ("L4", "Recliner")
