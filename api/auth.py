"""Signing in. The auth service checks who somebody is; this keeps our own cookie for them afterwards."""
import hashlib
import json
import os
import secrets
import urllib.error
import urllib.request
from datetime import timedelta

URL = os.environ.get("AUTH_URL", "https://auth.dhiranreddy.cyou").rstrip("/")
PROJECT = os.environ.get("AUTH_PROJECT", "standpoint")
SESSION = timedelta(days=30)


class Refused(Exception):
    """The auth service doesn't accept that token or code."""


class Unreachable(Exception):
    """The auth service didn't answer."""


def ask(path: str, token: str | None = None, body: dict | None = None) -> dict:
    headers = {"Content-Type": "application/json", "User-Agent": "Standpoint"} | ({"Authorization": f"Bearer {token}"} if token else {})
    try:
        with urllib.request.urlopen(urllib.request.Request(f"{URL}/{path}", body and json.dumps(body).encode(), headers), timeout=8) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        raise (Refused if e.code in (400, 401, 403, 404) else Unreachable)(f"{path}: {e.code}") from e
    except (OSError, ValueError) as e:
        raise Unreachable(str(e)) from e


def who(token: str) -> dict:
    """The person a token belongs to. It must have been made for us: other sites use the same service, and theirs would work too."""
    answer = ask("me", token)
    if answer["project_id"] != PROJECT:
        raise Refused("made for another project")
    return answer["user"]


def account(db, person: dict) -> dict:
    """Our row for them, made the first time they come."""
    email = person["email"].lower()
    name = (person["name"] or "").strip()[:80] or email.partition("@")[0]
    if person["email_verified"]:
        # Accounts from before the auth service. Only a proven email opens one, since anyone can type somebody else's.
        db.execute("""UPDATE users SET auth_id = %(id)s WHERE id = (SELECT min(id) FROM users WHERE email = %(email)s AND auth_id IS NULL)
                      AND NOT EXISTS (SELECT 1 FROM users WHERE auth_id = %(id)s)""", {"id": person["id"], "email": email})
    return db.execute("""INSERT INTO users (auth_id, name, email, email_proven) VALUES (%s, %s, %s, %s)
                         ON CONFLICT (auth_id) DO UPDATE SET name = excluded.name, email = excluded.email, email_proven = excluded.email_proven RETURNING id, name, email""", (person["id"], name, email, person["email_verified"])).fetchone()


def token_hash(token: str) -> bytes:
    return hashlib.sha256(token.encode()).digest()


def open_session(db, user_id: int) -> str:
    token = secrets.token_urlsafe(32)
    db.execute("DELETE FROM sessions WHERE expires_at < now()")
    db.execute("INSERT INTO sessions VALUES (%s, %s, now() + %s)", (token_hash(token), user_id, SESSION))
    return token
