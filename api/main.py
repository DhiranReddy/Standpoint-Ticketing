import os
import re
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Annotated, Literal

import psycopg
from fastapi import Cookie, Depends, FastAPI, HTTPException, Request, Response
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool
from pydantic import BaseModel, Field, field_validator

import auth
import catalogue

DATABASE_URL = os.environ.get("DATABASE_URL", "postgresql://standpoint:standpoint@localhost:5433/standpoint")
SECURE = os.environ.get("COOKIE_SECURE", "0") == "1"
COOKIE = "standpoint_session"
TRIES, WINDOW = 8, timedelta(minutes=15)

pool = ConnectionPool(DATABASE_URL, open=False, min_size=1, max_size=10, kwargs={"row_factory": dict_row})
filled: date | None = None


def today() -> date:
    return datetime.now(catalogue.IST).date()


def fill_week(db):
    """Adds the newest day's shows the first time anyone asks on a new date."""
    global filled
    if filled != today():
        catalogue.add_shows(db, today())
        filled = today()


@asynccontextmanager
async def lifespan(_: FastAPI):
    pool.open(wait=True, timeout=30)
    with pool.connection() as db:
        # Only one worker at a time may create tables.
        db.execute("SELECT pg_advisory_xact_lock(7321)")
        db.execute(Path(__file__).with_name("schema.sql").read_text())
        catalogue.seed(db)
        fill_week(db)
    yield
    pool.close()


app = FastAPI(title="Standpoint", lifespan=lifespan)


def connection():
    with pool.connection() as db:
        yield db


Db = Annotated[psycopg.Connection, Depends(connection)]
Token = Annotated[str | None, Cookie(alias=COOKIE)]


# ---- Accounts --------------------------------------------------------------

class SignIn(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=200)

    @field_validator("email")
    @classmethod
    def tidy(cls, v: str) -> str:
        v = v.strip().lower()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s.]+", v):
            raise ValueError("bad email")
        return v


class SignUp(SignIn):
    name: str = Field(max_length=80)
    password: str = Field(min_length=8, max_length=200)

    @field_validator("name")
    @classmethod
    def named(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("empty name")
        return v.strip()


def give_cookie(response: Response, token: str):
    response.set_cookie(COOKIE, token, max_age=int(auth.SESSION.total_seconds()), httponly=True, samesite="lax", secure=SECURE, path="/")


@app.post("/api/sign-up", status_code=201)
def sign_up(body: SignUp, response: Response, db: Db):
    user = db.execute(
        "INSERT INTO users (name, email, password) VALUES (%s, %s, %s) ON CONFLICT (email) DO NOTHING RETURNING id, name, email",
        (body.name, body.email, auth.hash_password(body.password))).fetchone()
    if not user:
        raise HTTPException(409, "That email already has an account. Sign in instead.")
    give_cookie(response, auth.open_session(db, user["id"]))
    return {"name": user["name"], "email": user["email"]}


@app.post("/api/sign-in")
def sign_in(body: SignIn, request: Request, response: Response):
    # ponytail: keyed on email plus the direct peer; read the proxy's client address once deployed behind one.
    key = f"{body.email}|{request.client.host if request.client else ''}"
    with pool.connection() as db:
        db.execute("DELETE FROM failed_logins WHERE at < now() - %s", (WINDOW,))
        failed = db.execute("SELECT count(*) AS n FROM failed_logins WHERE key = %s", (key,)).fetchone()["n"]
    if failed >= TRIES:
        raise HTTPException(429, "Too many wrong passwords. Try again in 15 minutes.")
    with pool.connection() as db:
        user = db.execute("SELECT id, name, email, password FROM users WHERE email = %s", (body.email,)).fetchone()
    ok = auth.check_password(body.password, user and user["password"])
    with pool.connection() as db:
        if not ok:
            db.execute("INSERT INTO failed_logins (key) VALUES (%s)", (key,))
        else:
            db.execute("DELETE FROM failed_logins WHERE key = %s", (key,))
            give_cookie(response, auth.open_session(db, user["id"]))
    if not ok:
        # Raised after the block above, so the failed try is saved.
        raise HTTPException(401, "That email and password don't match.")
    return {"name": user["name"], "email": user["email"]}


@app.post("/api/sign-out", status_code=204)
def sign_out(response: Response, db: Db, token: Token = None):
    if token:
        db.execute("DELETE FROM sessions WHERE token_hash = %s", (auth.token_hash(token),))
    response.delete_cookie(COOKIE, path="/")


@app.get("/api/me")
def me(db: Db, token: Token = None):
    user = token and db.execute(
        "SELECT u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = %s AND s.expires_at > now()",
        (auth.token_hash(token),)).fetchone()
    return user or None


# ---- Listings --------------------------------------------------------------

@app.get("/api/cities")
def cities(db: Db):
    return db.execute("SELECT slug, name, local_name, lang FROM cities ORDER BY position").fetchall()


@app.get("/api/cities/{city}")
def listings(city: str, db: Db, kind: Literal["movie", "cricket", "football"] = "movie", day: date | None = None):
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
                  e.slug, e.kind, e.title, e.local_title, e.language, e.certificate, e.minutes, e.genre, e.about
           FROM shows s JOIN venues v ON v.slug = s.venue JOIN events e ON e.slug = s.event
           WHERE v.city = %(city)s AND e.kind = %(kind)s AND s.starts_at > now()
             AND (%(day)s::date IS NULL OR (s.starts_at AT TIME ZONE 'Asia/Kolkata')::date = %(day)s)
           ORDER BY e.slug, v.name, s.starts_at""",
        {"city": city, "kind": kind, "day": day if kind == "movie" else None}).fetchall()
    events: dict[str, dict] = {}
    for r in rows:
        e = events.setdefault(r["slug"], {k: r[k] for k in ("slug", "kind", "title", "local_title", "language", "certificate", "minutes", "genre", "about")} | {"venues": {}})
        v = e["venues"].setdefault(r["venue_slug"], {"name": r["venue"], "area": r["area"], "shows": []})
        v["shows"].append({k: r[k] for k in ("id", "starts_at", "format", "price_from", "on_sale_at")})
    out = [e | {"venues": list(e["venues"].values())} for e in events.values()]
    out.sort(key=lambda e: e["venues"][0]["shows"][0]["starts_at"] if kind != "movie" else -sum(len(v["shows"]) for v in e["venues"]))
    order = ["movie", "cricket", "football"]
    return {"city": place, "kinds": sorted(kinds, key=order.index), "days": days, "day": day, "events": out}


@app.get("/api/shows/{show_id}")
def show(show_id: int, db: Db):
    row = db.execute(
        """SELECT s.id, s.starts_at, s.format, s.on_sale_at, s.starts_at < now() AS started, v.name AS venue, v.local_name AS venue_local, v.area, v.model,
                  c.slug AS city, c.name AS city_name, c.lang, e.slug AS event, e.kind, e.title, e.language, e.certificate, e.minutes
           FROM shows s JOIN venues v ON v.slug = s.venue JOIN cities c ON c.slug = v.city JOIN events e ON e.slug = s.event WHERE s.id = %s""",
        (show_id,)).fetchone()
    if not row:
        raise HTTPException(404, "That show doesn't exist.")
    return row
