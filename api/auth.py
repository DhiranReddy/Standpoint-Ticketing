"""Passwords and sessions, using only the standard library's crypto."""
import hashlib
import hmac
import secrets
from datetime import timedelta
from threading import Semaphore

SESSION = timedelta(days=30)
COST = dict(n=2**15, r=8, p=3, maxmem=64 * 1024 * 1024)
# Each one needs 32 MB, and a small server has 512.
hashing = Semaphore(4)


def scrypt(password: str, salt: bytes) -> str:
    with hashing:
        return hashlib.scrypt(password.encode(), salt=salt, **COST).hex()


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    return salt.hex() + "$" + scrypt(password, salt)


# Checked when the email is unknown, so both cases take the same time.
NOBODY = hash_password(secrets.token_hex(8))


def check_password(password: str, stored: str | None) -> bool:
    salt, want = (stored or NOBODY).split("$")
    return hmac.compare_digest(scrypt(password, bytes.fromhex(salt)), want) and stored is not None


def token_hash(token: str) -> bytes:
    return hashlib.sha256(token.encode()).digest()


def open_session(db, user_id: int) -> str:
    token = secrets.token_urlsafe(32)
    db.execute("DELETE FROM sessions WHERE expires_at < now()")
    db.execute("INSERT INTO sessions VALUES (%s, %s, now() + %s)", (token_hash(token), user_id, SESSION))
    return token
