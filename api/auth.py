"""Passwords and sessions, using only the standard library's crypto."""
import hashlib
import hmac
import secrets
from datetime import timedelta

SESSION = timedelta(days=30)
COST = dict(n=2**15, r=8, p=3, maxmem=64 * 1024 * 1024)


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    return salt.hex() + "$" + hashlib.scrypt(password.encode(), salt=salt, **COST).hex()


# Checked when the email is unknown, so both cases take the same time.
NOBODY = hash_password(secrets.token_hex(8))


def check_password(password: str, stored: str | None) -> bool:
    salt, want = (stored or NOBODY).split("$")
    got = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), **COST).hex()
    return hmac.compare_digest(got, want) and stored is not None


def token_hash(token: str) -> bytes:
    return hashlib.sha256(token.encode()).digest()


def open_session(db, user_id: int) -> str:
    token = secrets.token_urlsafe(32)
    db.execute("DELETE FROM sessions WHERE expires_at < now()")
    db.execute("INSERT INTO sessions VALUES (%s, %s, now() + %s)", (token_hash(token), user_id, SESSION))
    return token
