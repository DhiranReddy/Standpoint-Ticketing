"""Razorpay in test mode: creating orders, checking payments, sending refunds."""
import base64
import hashlib
import hmac
import json
import logging
import os
import urllib.error
import urllib.request

# Uvicorn prints this one.
log = logging.getLogger("uvicorn.error")

KEY_ID = os.environ.get("RAZORPAY_KEY_ID", "")
KEY_SECRET = os.environ.get("RAZORPAY_KEY_SECRET", "")
WEBHOOK_SECRET = os.environ.get("RAZORPAY_WEBHOOK_SECRET", "")
# Both change only when tools/fake_razorpay.py stands in for the real thing.
API = os.environ.get("RAZORPAY_API", "https://api.razorpay.com/v1")
CHECKOUT = os.environ.get("RAZORPAY_CHECKOUT", "https://checkout.razorpay.com/v1/checkout.js")

if KEY_ID and not KEY_ID.startswith("rzp_test_"):
    raise RuntimeError("Standpoint only takes test payments, so RAZORPAY_KEY_ID must start with rzp_test_")


class Unreachable(Exception):
    """Razorpay said no, or didn't answer."""


def call(path: str, body: dict | None = None, **headers: str) -> dict:
    """Sends the body, or asks for something when there isn't one."""
    basic = base64.b64encode(f"{KEY_ID}:{KEY_SECRET}".encode()).decode()
    req = urllib.request.Request(f"{API}/{path}", None if body is None else json.dumps(body).encode(),
                                 {"Authorization": f"Basic {basic}", "Content-Type": "application/json", **headers})
    try:
        # Razorpay waits 5 seconds for a webhook's answer, and a refund happens inside one.
        with urllib.request.urlopen(req, timeout=4) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        why = e.read().decode(errors="replace")
        log.warning("Razorpay refused %s: %s %s", path, e.code, why[:300])
        raise Unreachable(why) from e
    except (OSError, ValueError) as e:
        log.warning("Razorpay didn't answer %s: %r", path, e)
        raise Unreachable(str(e)) from e


def create_order(rupees: int, order_id: str) -> str:
    return call("orders", {
        "amount": rupees * 100, "currency": "INR", "notes": {"order": order_id},
        "payment": {"capture": "automatic", "capture_options": {"automatic_expiry_period": 12, "refund_speed": "normal"}},
    })["id"]


def refund(payment_id: str):
    try:
        call(f"payments/{payment_id}/refund", {}, **{"X-Refund-Idempotency": payment_id})
    except Unreachable as e:
        # An earlier try got through but its answer was lost.
        if "fully refunded already" not in str(e):
            raise


def payment(payment_id: str) -> dict:
    return call(f"payments/{payment_id}")


def payments_for(razorpay_order: str) -> list[dict]:
    """Every try at paying for an order, whether or not it worked."""
    return call(f"orders/{razorpay_order}/payments")["items"]


def matches(secret: str, body: bytes, signature: str) -> bool:
    want = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    return bool(secret) and hmac.compare_digest(want.encode(), signature.encode())


def signed(body: bytes, signature: str) -> bool:
    """A webhook really from Razorpay."""
    return matches(WEBHOOK_SECRET, body, signature)


def paid(razorpay_order: str, payment_id: str, signature: str) -> bool:
    """What the pay box hands the browser, really from Razorpay and for this order."""
    return matches(KEY_SECRET, f"{razorpay_order}|{payment_id}".encode(), signature)
