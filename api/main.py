import asyncio
import json
import logging
import os
import re
from contextlib import asynccontextmanager
from datetime import date, datetime
from pathlib import Path
from threading import Lock, Thread
from time import monotonic
from typing import Annotated, Literal
from urllib.parse import parse_qs, urlencode
from uuid import UUID

import psycopg
import segno
from fastapi import BackgroundTasks, Cookie, Depends, FastAPI, HTTPException, Request, Response
from fastapi.concurrency import contextmanager_in_threadpool
from fastapi.encoders import jsonable_encoder
from fastapi.responses import RedirectResponse
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool
from pydantic import BaseModel, Field

import auth
import booking
import catalogue
import films
import line
import mail
import pay

DATABASE_URL = os.environ.get("DATABASE_URL", "postgresql://standpoint:standpoint@localhost:5433/standpoint")
SECURE = os.environ.get("COOKIE_SECURE", "0") == "1"
SITE_URL = os.environ.get("SITE_URL", "http://localhost:3000").rstrip("/")
COOKIE, GOING, CITY = "standpoint_session", "standpoint_going", "standpoint_city"

if SECURE and "TICKET_SECRET" not in os.environ:
    raise RuntimeError("Set TICKET_SECRET to a long random value, or anyone could print tickets")

CONNECTIONS = 12
# Neon closes every connection when it sleeps, so each is checked before it is used.
pool = ConnectionPool(DATABASE_URL, open=False, min_size=1, max_size=CONNECTIONS, check=ConnectionPool.check_connection, kwargs={"row_factory": dict_row})
# A few connections stay free for sign-ins and payments, which take their own.
turns = asyncio.Semaphore(CONNECTIONS - 4)
filled: date | None = None
filling = Lock()


def today() -> date:
    return datetime.now(catalogue.IST).date()


def fill_week(db):
    """Adds the newest day's shows the first time anyone asks on a new date."""
    global filled
    if filled == today():
        return
    with filling:
        if filled != today():
            catalogue.add_shows(db, today(), films.known(db))
            filled = today()
            if films.KEY:
                Thread(target=refresh_films, daemon=True).start()


def refresh_films():
    """Asks TMDB once a day what's in theatres. Takes about 20 seconds, so visitors see yesterday's list meanwhile."""
    try:
        with pool.connection() as db:
            if films.asked_today(db):
                return
        if found := films.in_theatres():
            with pool.connection() as db:
                db.execute("SELECT pg_advisory_xact_lock(7321)")
                films.save(db, found)
                catalogue.add_shows(db, today(), films.known(db))
    except psycopg.Error:
        logging.getLogger("uvicorn.error").exception("The film list wasn't saved")


def send_refunds():
    """Sends back all the money that's owed. Razorpay may have been down when it was first tried."""
    with pool.connection() as db:
        owed = [p["id"] for p in db.execute("SELECT id FROM payments WHERE state = 'refund_due' ORDER BY created_at")]
    for payment in owed:
        try:
            give_back(payment)
        except pay.Unreachable:
            pass


def find_payments():
    """Asks Razorpay about orders that look unpaid. The buyer may have paid and closed the page before we heard.

    Each is asked about until an hour after it was made, and once more after that if the site was asleep. Newest first.
    """
    # ponytail: 100 a minute, one at a time. Set up the webhook too if a sale ever leaves more than that unfinished.
    with pool.connection() as db:
        unsure = db.execute("""SELECT id, razorpay_order FROM orders WHERE razorpay_order IS NOT NULL AND state IN ('held', 'released')
                               AND created_at > now() - interval '7 days' AND (checked_at IS NULL OR checked_at < created_at + interval '1 hour')
                               ORDER BY created_at DESC LIMIT 100""").fetchall()
    for o in unsure:
        try:
            for payment in pay.payments_for(o["razorpay_order"]):
                if payment["status"] == "captured":
                    take(payment)
        except pay.Unreachable:
            continue
        with pool.connection() as db:
            db.execute("UPDATE orders SET checked_at = now() WHERE id = %s", (o["id"],))


mailing = Lock()


def send_emails():
    """Sends what's waiting, oldest first, and stops at the first one Resend can't take yet. The next minute tries again.

    One at a time, so a rush of buyers can't use up the connections. The row stays locked meanwhile, in case another copy of the API is sending too.
    """
    if not mail.KEY or not mailing.acquire(blocking=False):
        return
    try:
        while True:
            with pool.connection() as db:
                # Resend remembers what it sent for a day. A later try could send the same email twice.
                o = db.execute(
                    """SELECT m.kind, m.order_id, u.email, o.amount, o.seats, e.title, e.kind AS event, e.minutes, s.starts_at, v.name AS venue, v.area, v.city, c.name AS city_name,
                         s.starts_at - %s AS cancel_until,
                         ARRAY(SELECT coalesce(x.section, '') FROM unnest(o.seats) WITH ORDINALITY AS t(seat, n)
                               LEFT JOIN seats x ON x.model = coalesce(s.model, v.model) AND x.seat = t.seat ORDER BY n) AS sections
                       FROM emails m JOIN orders o ON o.id = m.order_id JOIN users u ON u.id = o.user_id JOIN shows s ON s.id = o.show_id
                         JOIN venues v ON v.slug = s.venue JOIN cities c ON c.slug = v.city JOIN events e ON e.slug = s.event
                       WHERE m.done_at IS NULL AND m.created_at > now() - interval '23 hours' AND u.email_proven AND u.deleted_at IS NULL
                         AND (m.kind = 'cancelled' OR o.state = 'paid')
                       ORDER BY m.created_at LIMIT 1 FOR UPDATE OF m SKIP LOCKED""", (booking.CANCEL,)).fetchone()
                if not o:
                    return
                mail.send(o | {"site": SITE_URL})
                db.execute("UPDATE emails SET done_at = now() WHERE order_id = %s AND kind = %s", (o["order_id"], o["kind"]))
    except mail.Later:
        pass
    finally:
        mailing.release()


def keep_paying_attention():
    while pay.KEY_ID:
        try:
            find_payments()
            send_refunds()
            send_emails()
        except Exception:  # Whatever went wrong, the next round must still come.
            logging.getLogger("uvicorn.error").exception("Payments weren't checked")
        if films.stopping.wait(60):
            return


@asynccontextmanager
async def lifespan(_: FastAPI):
    pool.open(wait=True, timeout=30)
    films.stopping.clear()
    with pool.connection() as db:
        # Only one worker at a time may create tables.
        db.execute("SELECT pg_advisory_xact_lock(7321)")
        db.execute(Path(__file__).with_name("schema.sql").read_text())
        catalogue.seed(db)
        fill_week(db)
    Thread(target=keep_paying_attention, daemon=True).start()
    yield
    films.stopping.set()
    pool.close()


app = FastAPI(title="Standpoint", lifespan=lifespan)


# Commits before the answer is sent, so nobody is told about a seat they didn't get.
async def connection():
    # Waits here, not in a thread: once every thread waits for a connection, the requests that have one can't get a thread to finish.
    async with turns, contextmanager_in_threadpool(pool.connection()) as db:
        yield db


Db = Annotated[psycopg.Connection, Depends(connection, scope="function")]
Token = Annotated[str | None, Cookie(alias=COOKIE)]
Chosen = Annotated[str | None, Cookie(alias=CITY)]


# ---- Accounts --------------------------------------------------------------

class Pass(BaseModel):
    access_token: str = Field(max_length=4000)


def give_cookie(response: Response, token: str):
    response.set_cookie(COOKIE, token, max_age=int(auth.SESSION.total_seconds()), httponly=True, samesite="lax", secure=SECURE, path="/")


@app.get("/api/auth")
def where_to_sign_in():
    """The sign-in page talks to the auth service itself, so passwords never pass through here."""
    return {"url": auth.URL, "project": auth.PROJECT}


def welcome(token: str, response: Response, city: str | None) -> dict:
    """Swaps the auth service's word for our own cookie."""
    person = auth.who(token)
    with pool.connection() as db:
        user = auth.account(db, person)
        give_cookie(response, auth.open_session(db, user["id"]))
        # A city picked before signing in becomes the account's, unless it already has one.
        db.execute("UPDATE users SET city = (SELECT slug FROM cities WHERE slug = %s) WHERE id = %s AND city IS NULL", (city, user["id"]))
    return {"name": user["name"], "email": user["email"]}


@app.post("/api/session", status_code=201)
def sign_in(body: Pass, response: Response, city: Chosen = None):
    try:
        return welcome(body.access_token, response, city)
    except auth.Refused:
        raise HTTPException(401, "That sign-in didn't work. Try again.")
    except auth.Unreachable:
        raise HTTPException(502, "The sign-in service isn't answering. Try again in a minute.")


def on_site(path: str) -> str:
    """Only paths on this site, so a crafted link can't send people elsewhere. The same rule as safePath in web/lib/when.ts."""
    return path if re.fullmatch(r"/(?![/\\])[^\s\\]*", path) else "/in"


@app.get("/api/auth/callback")
def came_back(code: str = "", error: str = "", going: Annotated[str | None, Cookie(alias=GOING)] = None, city: Chosen = None):
    """Where Google and GitHub sign-ins end up, by way of the auth service."""
    problem = "email" if error == "email_not_verified" else "cancelled" if error == "access_denied" else "failed"
    next = on_site(going or "")
    back = RedirectResponse(SITE_URL + next, 303)
    try:
        # Without our cookie, nobody here asked for this: it may be a link that signs you in as somebody else.
        if going and code:
            welcome(auth.ask("token/exchange", body={"code": code, "project_id": auth.PROJECT})["access_token"], back, city)
            problem = ""
    except (auth.Refused, auth.Unreachable):
        pass
    if problem:
        back = RedirectResponse(f"{SITE_URL}/?{urlencode({'next': next, 'problem': problem})}", 303)
    back.delete_cookie(GOING, path="/api/auth")
    return back


@app.get("/api/auth/{provider}")
def go_and_sign_in(provider: Literal["google", "github"], next: str = "/in"):
    to = RedirectResponse(f"{auth.URL}/oauth/{provider}?{urlencode({'project_id': auth.PROJECT, 'redirect_uri': SITE_URL + '/api/auth/callback'})}", 303)
    to.set_cookie(GOING, on_site(next), max_age=600, httponly=True, samesite="lax", secure=SECURE, path="/api/auth")
    return to


@app.post("/api/sign-out", status_code=204)
def sign_out(response: Response, db: Db, token: Token = None):
    if token:
        db.execute("DELETE FROM sessions WHERE token_hash = %s", (auth.token_hash(token),))
    response.delete_cookie(COOKIE, path="/")


def visitor(db: Db, token: Token = None):
    return token and db.execute(
        "SELECT u.id, u.name, u.email, u.staff FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = %s AND s.expires_at > now()",
        (auth.token_hash(token),)).fetchone() or None


async def member(user: Annotated[dict | None, Depends(visitor, scope="function")]):
    if not user:
        raise HTTPException(401, "Sign in first.")
    return user


async def door_staff(user: Annotated[dict, Depends(member, scope="function")]):
    if not user["staff"]:
        raise HTTPException(403, "Only door staff can check tickets.")


Visitor = Annotated[dict | None, Depends(visitor, scope="function")]
Member = Annotated[dict, Depends(member, scope="function")]


@app.get("/api/me")
def me(user: Visitor):
    return user and {"name": user["name"], "email": user["email"]}


@app.delete("/api/me", status_code=204)
def delete_account(response: Response, db: Db, user: Member):
    """Only here. The auth service's account is shared with other sites, so it stays."""
    try:
        booking.forget(db, user["id"])
    except booking.Refused as e:
        raise HTTPException(409, str(e))
    response.delete_cookie(COOKIE, path="/")
    response.delete_cookie(CITY, path="/")


# ---- Listings --------------------------------------------------------------

@app.get("/api/cities")
def cities(db: Db):
    return db.execute("SELECT slug, name, local_name, lang FROM cities ORDER BY position").fetchall()


async def raw_body(request: Request) -> bytes:
    return await request.body()


@app.get("/api/city")
def my_city(db: Db, user: Visitor, city: Chosen = None):
    """The city this person picked: on their account, or else in this browser. Null until they have."""
    return db.execute("SELECT slug, name, local_name, lang FROM cities WHERE slug = COALESCE((SELECT city FROM users WHERE id = %s), %s)", (user and user["id"], city)).fetchone()


@app.post("/api/city")
def choose_city(db: Db, user: Visitor, body: Annotated[bytes, Depends(raw_body)]):
    """A plain form, so it works before the page's own code has loaded."""
    form = parse_qs(body.decode(errors="replace"))
    city, kind = form.get("city", [""])[0], form.get("kind", [""])[0]
    if not db.execute("SELECT 1 FROM cities WHERE slug = %s", (city,)).fetchone():
        raise HTTPException(404, "We don't cover that city yet.")
    if user:
        db.execute("UPDATE users SET city = %s WHERE id = %s", (city, user["id"]))
    to = RedirectResponse(f"/in/{city}" + (f"?kind={kind}" if kind in ("cricket", "football") else ""), 303)
    to.set_cookie(CITY, city, max_age=365 * 86400, httponly=True, samesite="lax", secure=SECURE, path="/")
    return to


@app.get("/api/cities/{city}")
def listings(city: str, db: Db, kind: Literal["movie", "cricket", "football", "racing"] = "movie", day: date | None = None):
    """What's on in a city. Films are listed for one day; matches are listed as they come."""
    fill_week(db)
    place = db.execute("SELECT slug, name, local_name, lang FROM cities WHERE slug = %s", (city,)).fetchone()
    if not place:
        raise HTTPException(404, "We don't cover that city yet.")
    kinds = [r["kind"] for r in db.execute(
        "SELECT DISTINCT e.kind FROM shows s JOIN venues v ON v.slug = s.venue JOIN events e ON e.slug = s.event WHERE v.city = %s AND s.starts_at > now()", (city,))]
    days = [r["day"] for r in db.execute(
        """SELECT DISTINCT (s.starts_at AT TIME ZONE 'Asia/Kolkata')::date AS day FROM shows s JOIN venues v ON v.slug = s.venue JOIN events e ON e.slug = s.event
           WHERE v.city = %s AND e.kind = 'movie' AND s.starts_at > now() ORDER BY 1 LIMIT %s""", (city, catalogue.DAYS))]
    if kind == "movie":
        # Late at night today has nothing left, so open on the first day that does.
        day = day if day in days else (days[0] if days else None)
    rows = db.execute(
        """SELECT s.id, s.starts_at, s.format, s.price_from, s.on_sale_at, v.slug AS venue_slug, v.name AS venue, v.area,
                  e.slug, e.kind, e.title, e.local_title, e.language, e.certificate, e.minutes, e.genre, e.about, e.poster, e.popularity
           FROM shows s JOIN venues v ON v.slug = s.venue JOIN events e ON e.slug = s.event
           WHERE v.city = %(city)s AND e.kind = %(kind)s AND s.starts_at > now()
             AND (%(day)s::date IS NULL OR (s.starts_at AT TIME ZONE 'Asia/Kolkata')::date = %(day)s)
           ORDER BY e.slug, v.name, s.starts_at""",
        {"city": city, "kind": kind, "day": day if kind == "movie" else None}).fetchall()
    local = catalogue.LOCAL.get(city, ())
    # Local films first, then the most popular.
    rows.sort(key=lambda r: (r["language"] not in local, -r["popularity"]))
    events: dict[str, dict] = {}
    for r in rows:
        e = events.setdefault(r["slug"], {k: r[k] for k in ("slug", "kind", "title", "local_title", "language", "certificate", "minutes", "genre", "about", "poster")} | {"venues": {}})
        v = e["venues"].setdefault(r["venue_slug"], {"name": r["venue"], "area": r["area"], "shows": []})
        v["shows"].append({k: r[k] for k in ("id", "starts_at", "format", "price_from", "on_sale_at")})
    out = [e | {"venues": list(e["venues"].values())} for e in events.values()]
    if kind != "movie":
        out.sort(key=lambda e: e["venues"][0]["shows"][0]["starts_at"])
    order = ["movie", "cricket", "football", "racing"]
    return {"city": place, "kinds": sorted(kinds, key=order.index), "days": days, "day": day, "events": out}


@app.get("/api/shows/{show_id}")
def show(show_id: int, db: Db):
    row = db.execute(
        """SELECT s.id, s.starts_at, s.format, s.on_sale_at, s.starts_at < now() AS started, v.name AS venue, v.local_name AS venue_local, v.area, coalesce(s.model, v.model) AS model,
                  c.slug AS city, c.name AS city_name, c.lang, e.slug AS event, e.kind, e.title, e.language, e.certificate, e.minutes, e.stills, e.trailer
           FROM shows s JOIN venues v ON v.slug = s.venue JOIN cities c ON c.slug = v.city JOIN events e ON e.slug = s.event WHERE s.id = %s""",
        (show_id,)).fetchone()
    if not row:
        raise HTTPException(404, "That show doesn't exist.")
    # The page works out for itself which seats those are.
    return row | {"presold": booking.PRESOLD}


# ---- Booking ---------------------------------------------------------------

class Ask(BaseModel):
    seats: list[str] = Field(min_length=1, max_length=booking.MAX_SEATS)


def as_order(o: dict) -> dict:
    left = (o["expires_at"] - datetime.now(o["expires_at"].tzinfo)).total_seconds()
    late = o["state"] == "held" and left <= 0
    # Seconds left, not a time, because the buyer's clock may be wrong.
    return {"id": o["id"], "seats": o["seats"], "amount": o["amount"], "state": "expired" if late else o["state"], "expires_in": max(0, left)}


def own_order(db, user: dict, order_id: UUID, lock="") -> dict:
    o = db.execute("SELECT * FROM orders WHERE id = %s AND user_id = %s" + lock, (order_id, user["id"])).fetchone()
    if not o:
        raise HTTPException(404, "That order isn't yours, or doesn't exist.")
    return o


def ticket_list(db, order_id) -> list[dict]:
    rows = db.execute("SELECT id, seat, used_at FROM tickets WHERE order_id = %s ORDER BY id", (order_id,))
    return [{"seat": t["seat"], "used_at": t["used_at"], "token": booking.token(t["id"])} for t in rows]


# Every open page asks for this list every few seconds, and in a sold-out ground it has thousands of names.
FRESH = 1.0
lists: dict[int, tuple[float, list[str], str]] = {}
listing = Lock()


def taken_seats(db, show_id: int) -> tuple[list[str], str]:
    """Every seat somebody has, and the same as JSON. Up to a second old, which is safe: only a hold decides who gets a seat."""
    at, seats, text = lists.get(show_id, (float("-inf"), [], ""))
    if monotonic() - at < FRESH:
        return seats, text
    # ponytail: one lock for all shows; a lock each if two big sales ever run together.
    with listing:
        at, seats, text = lists.get(show_id, (float("-inf"), [], ""))
        if monotonic() - at >= FRESH:
            now = monotonic()
            seats = [r["seat"] for r in db.execute("SELECT seat FROM show_seats WHERE show_id = %s AND (held_until IS NULL OR held_until > now())", (show_id,))]
            text = json.dumps(seats)
            lists[show_id] = (now, seats, text)
        return seats, text


@app.get("/api/shows/{show_id}/seats")
def seat_status(show_id: int, db: Db, user: Visitor):
    """Seats somebody else has, and what you're holding."""
    if user:
        line.seen(db, show_id, user["id"])
    mine = user and booking.live_hold(db, user["id"], show_id)
    seats, text = taken_seats(db, show_id)
    if mine:
        text = json.dumps([s for s in seats if s not in mine["seats"]])
    # Written by hand, because FastAPI would check all the names one by one.
    return Response(f'{{"taken": {text}, "order": {json.dumps(jsonable_encoder(mine and as_order(mine)))}}}', media_type="application/json")


def model_on_sale(db, show_id: int) -> str:
    s = db.execute(
        """SELECT coalesce(s.model, v.model) AS model, s.starts_at > now() AND (s.on_sale_at IS NULL OR s.on_sale_at <= now()) AS open
           FROM shows s JOIN venues v ON v.slug = s.venue WHERE s.id = %s""", (show_id,)).fetchone()
    if not s:
        raise HTTPException(404, "That show doesn't exist.")
    if not s["open"] or not s["model"]:
        raise HTTPException(409, "Seats for this show aren't on sale.")
    return s["model"]


@app.post("/api/shows/{show_id}/line")
def join_line(show_id: int, db: Db, user: Visitor):
    """Joins the line, or says how far you've come. Waiting is null once it's your turn, or if you're only looking around: holding a seat is what asks you to sign in."""
    model_on_sale(db, show_id)
    if not user:
        return {"waiting": None}
    waiting = line.join(db, show_id, user["id"])
    return {"waiting": waiting} | ({"again": line.again(waiting)} if waiting else {})


@app.post("/api/shows/{show_id}/hold", status_code=201)
def hold(show_id: int, ask: Ask, db: Db, user: Member):
    model = model_on_sale(db, show_id)
    waiting = line.join(db, show_id, user["id"])
    # Lets go of the line before waiting for any seat.
    db.commit()
    if waiting:
        raise HTTPException(429, f"There's a line for this show, and you're number {waiting}. Hold seats when it's your turn.")
    prices = [r["price"] for r in db.execute("SELECT price FROM seats WHERE model = %s AND seat = ANY(%s)", (model, ask.seats))]
    if len(prices) != len(ask.seats):
        raise HTTPException(422, f"Pick up to {booking.MAX_SEATS} different seats in this hall.")
    try:
        return as_order(booking.hold(db, user["id"], show_id, ask.seats, sum(prices)))
    except booking.Refused as e:
        raise HTTPException(409, str(e))


@app.get("/api/orders")
def orders(db: Db, user: Member):
    rows = db.execute(
        """SELECT o.*, e.title, e.slug AS event, e.kind, e.minutes, s.starts_at, v.name AS venue, v.local_name AS venue_local, v.area, coalesce(s.model, v.model) AS model, c.lang
           FROM orders o JOIN shows s ON s.id = o.show_id JOIN venues v ON v.slug = s.venue JOIN cities c ON c.slug = v.city JOIN events e ON e.slug = s.event
           WHERE o.user_id = %s AND o.state IN ('paid', 'refund_due', 'refunded') ORDER BY s.starts_at < now(), abs(extract(epoch FROM s.starts_at - now()))""",
        (user["id"],)).fetchall()
    out = []
    for o in rows:
        tickets, until = ticket_list(db, o["id"]), o["starts_at"] - booking.CANCEL
        can = o["state"] == "paid" and until > datetime.now(until.tzinfo) and not any(t["used_at"] for t in tickets)
        out.append(as_order(o) | {k: o[k] for k in ("title", "event", "kind", "minutes", "starts_at", "venue", "venue_local", "area", "lang", "model")} | {
            "tickets": tickets, "cancel_until": until if can else None,
            # An order refunded because its payment came too late never had tickets.
            "cancelled": o["state"] != "paid" and bool(tickets)})
    return out


@app.get("/api/orders/{order_id}")
def order(order_id: UUID, db: Db, user: Member):
    o = as_order(own_order(db, user, order_id))
    if o["state"] != "held":
        del o["expires_in"]
    return o | {"tickets": ticket_list(db, order_id)}


@app.delete("/api/orders/{order_id}", status_code=204)
def let_go(order_id: UUID, db: Db, user: Member):
    if own_order(db, user, order_id, " FOR UPDATE")["state"] != "held":
        raise HTTPException(409, "That order is already settled.")
    booking.release(db, order_id)


@app.post("/api/orders/{order_id}/pay")
def start_payment(order_id: UUID, user: Member):
    if not pay.KEY_ID:
        raise HTTPException(503, "Payments aren't set up on this copy of Standpoint yet.")
    with pool.connection() as db:
        o = own_order(db, user, order_id)
    if as_order(o)["state"] != "held":
        raise HTTPException(409, "Your five minutes ran out. Hold the seats again.")
    if not (rz := o["razorpay_order"]):
        try:
            made = pay.create_order(o["amount"], str(order_id))
        except pay.Unreachable:
            raise HTTPException(502, "Razorpay isn't answering. Your seats are still held, so try again.")
        # Two presses at once make two orders; the first one saved is the only one ever shown.
        with pool.connection() as db:
            rz = db.execute("UPDATE orders SET razorpay_order = COALESCE(razorpay_order, %s) WHERE id = %s RETURNING razorpay_order", (made, order_id)).fetchone()["razorpay_order"]
    return {"key": pay.KEY_ID, "order_id": rz, "amount": o["amount"] * 100, "checkout": pay.CHECKOUT, "expires_in": as_order(o)["expires_in"], "name": user["name"], "email": user["email"]}


def take(payment: dict):
    """Turns a captured payment into tickets, or sends the money back. Safe to call again with the same one."""
    with pool.connection() as db:
        owed = booking.settle(db, payment)
    if owed:
        give_back(payment["id"])


def give_back(payment: str):
    """Safe to call again, or twice at once: Razorpay refunds a payment only once."""
    pay.refund(payment)
    with pool.connection() as db:
        booking.refunded(db, payment)


@app.post("/api/orders/{order_id}/cancel")
def cancel_booking(order_id: UUID, user: Member, after: BackgroundTasks):
    try:
        with pool.connection() as db:
            own_order(db, user, order_id)
            booking.cancel(db, user["id"], order_id)
    except booking.Refused as e:
        raise HTTPException(409, str(e))
    after.add_task(send_emails)
    # The booking is cancelled by now, whatever Razorpay says. send_refunds tries again later.
    with pool.connection() as db:
        owed = [p["id"] for p in db.execute("SELECT id FROM payments WHERE order_id = %s AND state = 'refund_due'", (order_id,))]
    for payment in owed:
        try:
            give_back(payment)
        except pay.Unreachable:
            pass
    with pool.connection() as db:
        return {"state": own_order(db, user, order_id)["state"]}


class Receipt(BaseModel):
    payment: str = Field(pattern=r"^pay_\w{1,40}$")
    signature: str = Field(max_length=200)


@app.post("/api/orders/{order_id}/confirm")
def confirm_payment(order_id: UUID, receipt: Receipt, user: Member, after: BackgroundTasks):
    """The buyer's browser brings Razorpay's signed answer. The webhook does the same job, but can't reach a computer at home."""
    with pool.connection() as db:
        rz = own_order(db, user, order_id)["razorpay_order"]
    if not rz or not pay.paid(rz, receipt.payment, receipt.signature):
        raise HTTPException(400, "Razorpay didn't sign that.")
    try:
        # The signature proves who paid for what. Whether the money was taken, only Razorpay can say.
        payment = pay.payment(receipt.payment)
        if payment["order_id"] != rz:
            raise HTTPException(400, "That payment is for something else.")
        if payment["status"] == "captured":
            take(payment)
            after.add_task(send_emails)
    except pay.Unreachable:
        raise HTTPException(502, "Razorpay isn't answering.")
    with pool.connection() as db:
        return {"state": own_order(db, user, order_id)["state"]}


@app.post("/api/razorpay/webhook")
def razorpay_webhook(request: Request, body: Annotated[bytes, Depends(raw_body)], after: BackgroundTasks):
    """Razorpay says a payment was taken, even if the buyer has closed the page. An error here makes it send the same thing again."""
    if not pay.signed(body, request.headers.get("x-razorpay-signature", "")):
        raise HTTPException(400, "Bad signature.")
    event = json.loads(body)
    if event.get("event") not in ("payment.captured", "order.paid"):
        return {"ok": True}
    try:
        take(event["payload"]["payment"]["entity"])
    except pay.Unreachable:
        raise HTTPException(502, "The refund didn't go through yet.")
    after.add_task(send_emails)
    return {"ok": True}


# ---- At the door -----------------------------------------------------------

def signed_ticket(code: str) -> int:
    if (ticket := booking.read_token(code)) is None:
        raise HTTPException(404, "That isn't a Standpoint ticket.")
    return ticket


Ticket = Annotated[int, Depends(signed_ticket)]


@app.get("/api/tickets/{code}.svg")
def ticket_qr(code: str, _: Ticket):
    """The code is a link, so any phone camera at the door can open it."""
    svg = segno.make(f"{SITE_URL}/door/{code}", error="m").svg_inline(scale=4, border=0, dark="#1d1413")
    return Response(svg.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ', 1), media_type="image/svg+xml", headers={"Cache-Control": "private, max-age=86400"})


def at_door(db, ticket: int) -> dict:
    row = db.execute(
        """SELECT t.seat, t.used_at, t.cancelled_at IS NOT NULL AS cancelled, u.name, e.title, s.starts_at, v.name AS venue FROM tickets t JOIN orders o ON o.id = t.order_id JOIN users u ON u.id = o.user_id
           JOIN shows s ON s.id = o.show_id JOIN venues v ON v.slug = s.venue JOIN events e ON e.slug = s.event WHERE t.id = %s""", (ticket,)).fetchone()
    if not row:
        raise HTTPException(404, "That isn't a Standpoint ticket.")
    return row


@app.get("/api/door/{code}", dependencies=[Depends(door_staff, scope="function")])
def check_ticket(ticket: Ticket, db: Db):
    return at_door(db, ticket)


@app.post("/api/door/{code}", dependencies=[Depends(door_staff, scope="function")])
def use_ticket(ticket: Ticket, db: Db):
    if not db.execute("UPDATE tickets SET used_at = now() WHERE id = %s AND used_at IS NULL AND cancelled_at IS NULL RETURNING id", (ticket,)).fetchone():
        raise HTTPException(409, "This booking was cancelled." if at_door(db, ticket)["cancelled"] else "This ticket has already been used.")
    return at_door(db, ticket)
