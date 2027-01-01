"""Resend: one email when a booking is paid, and one when it's cancelled.

Neither carries an entry code, so passing one on lets nobody in.
"""
import json
import logging
import os
import urllib.error
import urllib.request
from html import escape

from catalogue import IST

log = logging.getLogger("uvicorn.error")

KEY = os.environ.get("RESEND_API_KEY", "")
# The part after the @ must be a domain proven in the Resend account the key belongs to.
FROM = os.environ.get("MAIL_FROM", "Standpoint <tickets@dhiranreddy.cyou>")
API = "https://api.resend.com"
# The colours of the tickets on the site.
PAPER = {"Silver": "#b9d3c6", "Gold": "#f0cb5f", "Recliner": "#eea9a3"}


class Later(Exception):
    """It wasn't sent this time, but may be next time."""


def owe(db, order_id, kind: str):
    """Notes an email to send, in the same transaction as what it's about. Without a key there's none, so switching emails on writes to nobody about the past."""
    if KEY:
        db.execute("INSERT INTO emails (order_id, kind) VALUES (%s, %s) ON CONFLICT DO NOTHING", (order_id, kind))


def send(o: dict):
    """Returns once Resend has it, or never will."""
    body = {"from": FROM, "to": [o["email"]], **write(o)}
    req = urllib.request.Request(f"{API}/emails", json.dumps(body).encode(), {
        "Authorization": f"Bearer {KEY}", "Content-Type": "application/json", "User-Agent": "Standpoint",
        # Resend sends only once for each of these in a day, even if its answer got lost.
        "Idempotency-Key": f"{o['kind']}/{o['order_id']}"})
    try:
        with urllib.request.urlopen(req, timeout=8):
            return
    except urllib.error.HTTPError as e:
        try:
            name = str(json.load(e).get("name"))
        except (OSError, ValueError, AttributeError):
            name = ""
        # Only the name of the problem: its message can contain the address.
        log.warning("Resend refused the %s email for %s: %s %s", o["kind"], o["order_id"], e.code, name[:60])
        # A wrong key or an unproven domain can be put right within the day.
        if e.code in (401, 403, 429) or e.code >= 500 or name == "concurrent_idempotent_requests":
            raise Later from e
    except OSError as e:
        log.warning("Resend didn't answer: %r", e)
        raise Later from e


def seat_name(seat: str, section: str) -> tuple[str, str]:
    """Cinema seats look like H11. Stadium seats look like C-2-F14: stand, block, seat."""
    _, *block, place = seat.rsplit("-", 2) if "-" in seat else ("", seat)
    return place, f"{section}, block {block[0]}" if block else section


def write(o: dict) -> dict:
    t = o["starts_at"].astimezone(IST)
    when = f"{t:%A}, {t.day} {t:%B}, {t.hour % 12 or 12}:{t:%M} {'am' if t.hour < 12 else 'pm'}"
    where = f"{o['venue']}, {o['area']}"
    seats = [(*seat_name(s, section), PAPER.get(section, "#d5d8d4")) for s, section in zip(o["seats"], o["sections"])]
    money, link = f"₹{o['amount']:,}", f"{o['site']}/tickets"
    if o["kind"] == "paid":
        subject, heading = f"Your tickets for {o['title']}", "You're booked"
        says = f"You paid {money}. Your entry codes are on the site, behind your sign-in, so it's safe to pass this email on."
        go = "Open your tickets"
    else:
        subject, heading = f"Cancelled: {o['title']}", "Your booking is cancelled"
        says = f"Your {money} is being sent back, and these tickets no longer work."
        go = "See your bookings"
    small = "Standpoint is a demo. Showtimes and payments are tests, so no real money moves and the venue doesn't know about this booking."
    text = "\n".join([heading, "", o["title"], where, when, "", *(f"{big}  {kind}" for big, kind, _ in seats), "", says, "", f"{go}: {link}", "", small, ""])
    rows = "".join(
        f"""<tr><td style="background:{paper};color:#1d1413;padding:14px 20px;{'border-top:2px dashed #8b8073;' if i else ''}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td style="font-size:44px;line-height:1;font-weight:800;color:#1d1413">{escape(big)}</td>
<td align="right" style="font-size:16px;line-height:1.25;color:#1d1413">{escape(kind)}</td></tr></table></td></tr>"""
        for i, (big, kind, paper) in enumerate(seats))
    html = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="dark"><title>{escape(subject)}</title></head>
<body style="margin:0;background:#000">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#000;font-family:'Anek Latin','Arial Narrow',Arial,sans-serif"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;text-align:left;color:#fff">
<tr><td style="font-size:18px;padding-bottom:20px;color:#fff">{heading}</td></tr>
<tr><td style="font-size:34px;line-height:1.05;font-weight:700;color:#fff">{escape(o['title'])}</td></tr>
<tr><td style="font-size:17px;line-height:1.4;padding:10px 0 22px;color:#d4d4d4">{escape(where)}<br>{when}</td></tr>
<tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0">{rows}</table></td></tr>
<tr><td style="font-size:17px;line-height:1.4;padding:22px 0;color:#fff">{says}</td></tr>
<tr><td><a href="{escape(link)}" style="display:inline-block;background:#ecd9b4;color:#1d1413;font-size:17px;font-weight:600;padding:13px 20px;text-decoration:none">{go}</a></td></tr>
<tr><td style="font-size:14px;line-height:1.4;padding-top:28px;color:#a3a3a3">{small}</td></tr>
</table></td></tr></table></body></html>"""
    return {"subject": subject, "text": text, "html": html}
