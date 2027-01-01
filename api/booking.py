"""Holds, sales and tickets. Postgres decides who gets a seat; nothing here does.

Locks are always taken in the same order (user, order, seats by name), so buyers wait for each other but never deadlock.
"""
import base64
import hashlib
import hmac
import os
from datetime import timedelta

import psycopg

import line
import mail
from catalogue import IST

HOLD = timedelta(minutes=5)
MAX_SEATS = 10
# Holds somebody may take in an hour without paying, in all shows together. Otherwise they could keep seats for ever by holding them again.
MAX_HOLDS = 5
# How long before the start a booking can still be cancelled.
CANCEL = timedelta(hours=2)
# Seats that were gone before anyone here came, so a new show isn't empty. PRESOLD=0 turns them off.
PRESOLD = os.environ.get("PRESOLD", "1") != "0"
TICKET_SECRET = os.environ.get("TICKET_SECRET", "for this machine only").encode()


class Refused(Exception):
    """Why a hold or a cancellation didn't happen, in words for the buyer."""


def scramble(text: str) -> float:
    """The same number from 0 to 1 for the same text, here and in web/lib/presold.ts: FNV-1a, then stirred so that neighbours differ."""
    h = 0x811C9DC5
    for byte in text.encode():
        h = (h ^ byte) * 0x01000193 & 0xFFFFFFFF
    for shift, times in ((16, 0x85EBCA6B), (13, 0xC2B2AE35), (16, 1)):
        h = (h ^ h >> shift) * times & 0xFFFFFFFF
    return h / 2**32


def presold(show_id: int, seat: str) -> bool:
    """Whether somebody made up already has this seat. Worked out from its name, so it needs no rows and never changes.

    People sit in twos, threes and fours, and some stands and rows are busier than others.
    """
    row = seat.rstrip("0123456789")
    together = 2 + int(scramble(f"{show_id}/{row}/size") * 3)
    group = (int(seat[len(row):]) + int(scramble(f"{show_id}/{row}/from") * together)) // together
    return scramble(f"{show_id}/{row}/{group}") < 0.08 + 0.34 * scramble(f"{show_id}/{row.split('-')[0]}")


def grab(db, show_id: int, order_id, seats: list[str], until) -> set[str]:
    """Takes every seat that is free, or already this order's, in one statement. Returns the ones it got.

    clock_timestamp, not now: this may have waited for another buyer since the transaction began.
    """
    return {r["seat"] for r in db.execute(
        """INSERT INTO show_seats (show_id, seat, order_id, held_until)
           SELECT %s, seat, %s, %s FROM unnest(%s::text[]) AS seat ORDER BY seat
           ON CONFLICT (show_id, seat) DO UPDATE SET order_id = excluded.order_id, held_until = excluded.held_until
           WHERE show_seats.held_until <= clock_timestamp() OR (show_seats.order_id = excluded.order_id AND show_seats.held_until IS NOT NULL)
           RETURNING seat""", (show_id, order_id, until, seats))}


def has(db, user_id: int, show_id: int, but=None) -> int:
    return db.execute(
        """SELECT count(*) AS n FROM show_seats s JOIN orders o ON o.id = s.order_id
           WHERE o.user_id = %s AND s.show_id = %s AND o.id IS DISTINCT FROM %s AND (s.held_until IS NULL OR s.held_until > now())""",
        (user_id, show_id, but)).fetchone()["n"]


def live_hold(db, user_id: int, show_id: int):
    return db.execute("SELECT * FROM orders WHERE user_id = %s AND show_id = %s AND state = 'held' AND expires_at > now()", (user_id, show_id)).fetchone()


def gone(seats: list[str]) -> str:
    return f"{' and '.join(seats)} {'has' if len(seats) == 1 else 'have'} just been taken. Pick again."


def hold(db, user_id: int, show_id: int, seats: list[str], amount: int):
    """All the seats or none. Must run in one transaction, which a refusal rolls back."""
    if PRESOLD and (lost := [s for s in seats if presold(show_id, s)]):
        raise Refused(gone(lost))
    db.execute("SELECT 1 FROM users WHERE id = %s FOR UPDATE", (user_id,))
    old = live_hold(db, user_id, show_id)
    if old and set(old["seats"]) == set(seats):
        return old
    tries = db.execute("SELECT created_at FROM orders WHERE user_id = %s AND state IN ('held', 'released') AND created_at > now() - interval '1 hour' ORDER BY created_at DESC OFFSET %s LIMIT 1",
                       (user_id, MAX_HOLDS - 1)).fetchone()
    if tries:
        again = (tries["created_at"] + timedelta(hours=1, minutes=1)).astimezone(IST)
        raise Refused(f"You've held seats {MAX_HOLDS} times in the last hour without paying, and others want a chance. Try again after {again:%I:%M} {again:%p}.".replace("after 0", "after ").replace("AM.", "am.").replace("PM.", "pm."))
    if old:
        # Swapping: lock everything involved in order before letting go of anything.
        db.execute("SELECT 1 FROM show_seats WHERE show_id = %s AND seat = ANY(%s) ORDER BY seat FOR UPDATE", (show_id, seats + old["seats"]))
        release(db, old["id"])
    sold = has(db, user_id, show_id)
    if sold + len(seats) > MAX_SEATS:
        raise Refused(f"You already have {sold} for this show, and {MAX_SEATS} seats is the limit.")
    order = db.execute(
        "INSERT INTO orders (user_id, show_id, seats, amount, expires_at) VALUES (%s, %s, %s, %s, clock_timestamp() + %s) RETURNING *",
        (user_id, show_id, seats, amount, HOLD)).fetchone()
    try:
        got = grab(db, show_id, order["id"], seats, order["expires_at"])
    except psycopg.errors.DeadlockDetected:
        raise Refused("Those seats are being taken right now. Try again.")
    lost = [s for s in seats if s not in got]
    if lost:
        raise Refused(gone(lost))
    return order


def release(db, order_id):
    db.execute("DELETE FROM show_seats WHERE order_id = %s AND held_until IS NOT NULL", (order_id,))
    db.execute("UPDATE orders SET state = 'released' WHERE id = %s", (order_id,))


def settle(db, payment: dict) -> bool:
    """Records a captured payment and turns the hold into tickets. True if the money has to go back."""
    found = db.execute("SELECT id, user_id FROM orders WHERE razorpay_order = %s", (payment["order_id"],)).fetchone()
    if not found:
        return False
    buyer = db.execute("SELECT deleted_at FROM users WHERE id = %s FOR UPDATE", (found["user_id"],)).fetchone()
    order = db.execute("SELECT * FROM orders WHERE id = %s FOR UPDATE", (found["id"],)).fetchone()
    new = db.execute("INSERT INTO payments (id, order_id, amount_paise, state) VALUES (%s, %s, %s, 'kept') ON CONFLICT DO NOTHING RETURNING id",
                     (payment["id"], order["id"], payment["amount"])).fetchone()
    if not new:
        return db.execute("SELECT state FROM payments WHERE id = %s", (payment["id"],)).fetchone()["state"] == "refund_due"

    right = payment["currency"] == "INR" and payment["amount"] == order["amount"] * 100
    # Tickets were already made, so this is a second payment. Cancelling keeps them, so it can't be undone by one either.
    right = right and not db.execute("SELECT 1 FROM tickets WHERE order_id = %s", (order["id"],)).fetchone()
    if right and not buyer["deleted_at"] and has(db, order["user_id"], order["show_id"], order["id"]) + len(order["seats"]) <= MAX_SEATS:
        try:
            with db.transaction():
                if len(grab(db, order["show_id"], order["id"], order["seats"], None)) < len(order["seats"]):
                    raise Refused
                db.execute("UPDATE orders SET state = 'paid' WHERE id = %s", (order["id"],))
                db.execute("INSERT INTO tickets (order_id, seat) SELECT %s, unnest(%s::text[])", (order["id"], order["seats"]))
                line.leave(db, order["show_id"], order["user_id"])
                mail.owe(db, order["id"], "paid")
            return False
        except Refused:
            pass
    db.execute("UPDATE payments SET state = 'refund_due' WHERE id = %s", (payment["id"],))
    if order["state"] != "paid":
        release(db, order["id"])
        db.execute("UPDATE orders SET state = 'refund_due' WHERE id = %s", (order["id"],))
    return True


def refunded(db, payment_id: str):
    p = db.execute("UPDATE payments SET state = 'refunded' WHERE id = %s RETURNING order_id", (payment_id,)).fetchone()
    db.execute("""UPDATE orders SET state = 'refunded' WHERE id = %s AND state = 'refund_due'
                  AND NOT EXISTS (SELECT 1 FROM payments WHERE order_id = orders.id AND state = 'refund_due')""", (p["order_id"],))


def cancel(db, user_id: int, order_id):
    """Gives a paid booking up: every ticket stops working, the seats are free, and the money is owed back. All of it or none.

    Must run in one transaction, which a refusal rolls back.
    """
    db.execute("SELECT 1 FROM users WHERE id = %s FOR UPDATE", (user_id,))
    order = db.execute(
        "SELECT o.*, s.starts_at - clock_timestamp() < %s AS late FROM orders o JOIN shows s ON s.id = o.show_id WHERE o.id = %s FOR UPDATE OF o",
        (CANCEL, order_id)).fetchone()
    if order["state"] in ("refund_due", "refunded"):
        return
    if order["state"] != "paid":
        raise Refused("That booking isn't paid for, so there's nothing to cancel.")
    if order["late"]:
        raise Refused("Bookings can't be cancelled in the last two hours before the start.")
    # The door marks a ticket used in the same way, so only one of the two can win.
    good = db.execute("UPDATE tickets SET cancelled_at = now() WHERE order_id = %s AND used_at IS NULL RETURNING id", (order_id,)).fetchall()
    if len(good) < len(order["seats"]):
        raise Refused("A ticket from this booking has been used, so it can't be cancelled.")
    db.execute("SELECT 1 FROM show_seats WHERE order_id = %s ORDER BY seat FOR UPDATE", (order_id,))
    db.execute("DELETE FROM show_seats WHERE order_id = %s", (order_id,))
    db.execute("UPDATE payments SET state = 'refund_due' WHERE order_id = %s AND state = 'kept'", (order_id,))
    db.execute("UPDATE orders SET state = 'refund_due' WHERE id = %s", (order_id,))
    mail.owe(db, order_id, "cancelled")


def forget(db, user_id: int):
    """Deletes an account: takes the person out of it, but keeps what was paid. Must run in one transaction."""
    db.execute("SELECT 1 FROM users WHERE id = %s FOR UPDATE", (user_id,))
    if db.execute("SELECT 1 FROM orders o JOIN shows s ON s.id = o.show_id WHERE o.user_id = %s AND o.state = 'paid' AND s.starts_at > now()", (user_id,)).fetchone():
        raise Refused("You have tickets for something that hasn't started. Cancel them first, or wait until it has.")
    for o in db.execute("SELECT id FROM orders WHERE user_id = %s AND state = 'held' ORDER BY id FOR UPDATE", (user_id,)).fetchall():
        release(db, o["id"])
    db.execute("DELETE FROM sessions WHERE user_id = %s", (user_id,))
    db.execute("DELETE FROM line WHERE user_id = %s", (user_id,))
    db.execute("UPDATE users SET name = 'Deleted account', email = '', auth_id = NULL, city = NULL, staff = false, deleted_at = now() WHERE id = %s", (user_id,))


# ---- Tickets ---------------------------------------------------------------

def token(ticket_id: int) -> str:
    sig = hmac.new(TICKET_SECRET, str(ticket_id).encode(), hashlib.sha256).digest()[:18]
    return f"{ticket_id}.{base64.urlsafe_b64encode(sig).decode()}"


def read_token(value: str) -> int | None:
    """The ticket's number, if we signed it."""
    number = value.partition(".")[0]
    if not (number.isascii() and number.isdigit() and len(number) < 19):
        return None
    return int(number) if hmac.compare_digest(token(int(number)).encode(), value.encode()) else None
