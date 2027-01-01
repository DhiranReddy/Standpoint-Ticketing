"""Resend: one email when a booking is paid, and one when it's cancelled.

Neither carries an entry code, so passing one on lets nobody in.
"""
import json
import logging
import os
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from html import escape
from urllib.parse import urlencode

from catalogue import IST

log = logging.getLogger("uvicorn.error")

KEY = os.environ.get("RESEND_API_KEY", "")
# The part after the @ must be a domain proven in the Resend account the key belongs to.
FROM = os.environ.get("MAIL_FROM", "Standpoint <tickets@dhiranreddy.cyou>")
API = "https://api.resend.com"
# The colours of the tickets on the site.
PAPER = {"Silver": "#b9d3c6", "Gold": "#f0cb5f", "Recliner": "#eea9a3"}


# How many minutes each thing lasts, as in web/lib/stadium.ts and web/lib/calendar.ts.
LASTS = {"cricket": 200, "football": 115, "racing": 115}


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


def clock(t: datetime) -> str:
    return f"{t.hour % 12 or 12}:{t:%M} {'am' if t.hour < 12 else 'pm'}"


def calendar(o: dict, where: str) -> str:
    """The same link as googleCalendar in web/lib/calendar.ts."""
    start = o["starts_at"].astimezone(timezone.utc)
    end = start + timedelta(minutes=LASTS.get(o["event"]) or o["minutes"] or 150)
    return "https://calendar.google.com/calendar/render?" + urlencode({
        "action": "TEMPLATE", "text": o["title"], "dates": f"{start:%Y%m%dT%H%M%SZ}/{end:%Y%m%dT%H%M%SZ}", "location": where,
        "details": f"{'Seat' if len(o['seats']) == 1 else 'Seats'} {', '.join(o['seats'])}. A demo booking: these tickets won't get you in.\nYour tickets: {o['site']}/tickets"})


def write(o: dict) -> dict:
    """The words of an email, plain and laid out. Tables and inline styles, because that's all mail apps agree on."""
    t, many = o["starts_at"].astimezone(IST), len(o["seats"]) > 1
    day, at = f"{t:%A}, {t.day} {t:%B}", clock(t)
    where, money = f"{o['venue']}, {o['area']}", f"₹{o['amount']:,}"
    seats = [(*seat_name(s, section), PAPER.get(section, "#d5d8d4")) for s, section in zip(o["seats"], o["sections"])]
    paid = o["kind"] == "paid"
    if paid:
        subject, heading = f"You're booked: {o['title']}, {t:%a} {t.day} {t:%b}, {at}", "You're booked"
        intro = f"See you on {t:%A}. {'Your tickets are' if many else 'Your ticket is'} waiting on the site."
        go, link = f"Open your {'tickets' if many else 'ticket'}", f"{o['site']}/tickets"
        links = [("Add to Google Calendar", calendar(o, where)), ("Get directions", "https://www.google.com/maps/search/?" + urlencode({"api": 1, "query": f"{where}, {o['city_name']}"}))]
        notes = [("At the door", f"Open {'your tickets' if many else 'your ticket'} on your phone and show the code. Each one works once.")]
        if o["cancel_until"] > datetime.now(timezone.utc):
            u = o["cancel_until"].astimezone(IST)
            notes.append(("Change of plan?", f"You can cancel until {clock(u)} on {u:%A}, {u.day} {u:%B}, and get all {money} back."))
        notes.append(("Going with someone?", "Forward this to them. The codes aren't in it, so it lets nobody in by itself."))
    else:
        subject, heading = f"Cancelled: {o['title']}, {t:%a} {t.day} {t:%b}", "Your booking is cancelled"
        intro = f"Your {money} is on its way back to however you paid."
        go, link = f"See what else is on in {o['city_name']}", f"{o['site']}/in/{o['city']}"
        links = [("Your bookings", f"{o['site']}/tickets")]
        notes = [("Your seats" if many else "Your seat", f"{'They are' if many else 'It is'} back on sale, and the {'codes no longer work' if many else 'code no longer works'} at the door.")]
    total = "Paid" if paid else "Going back to you"
    small = "Standpoint is a demo, and this email is part of it. Payments are tests, so no real money moves, and the venue doesn't know about this booking."

    text = "\n".join([
        heading, intro, "", o["title"], f"{day}, {at}", where, "", *(f"{big}  {kind}" for big, kind, _ in seats), f"{total}: {money}", "",
        f"{go}: {link}", *(f"{name}: {to}" for name, to in links), "", *(f"{name} {say}" if name.endswith("?") else f"{name}: {say}" for name, say in notes), "", small, ""])

    e, paper, ink = escape, seats[0][2] if paid else "#d5d8d4", "#1d1413"
    table = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"'
    # A dashed line with a hole punched at each end, where a ticket tears.
    tear = f"""<tr><td style="background:{paper};padding:0">{table}><tr>
<td width="10" height="20" style="width:10px;height:20px;background:#000000;border-radius:0 10px 10px 0;font-size:0">&nbsp;</td>
<td style="padding:0 8px"><div style="border-top:2px dashed #8b8073;font-size:0;line-height:0">&nbsp;</div></td>
<td width="10" height="20" style="width:10px;height:20px;background:#000000;border-radius:10px 0 0 10px;font-size:0">&nbsp;</td></tr></table></td></tr>"""
    gone = "" if paid else "text-decoration:line-through;"
    rows = "".join(f"""<tr><td style="padding:7px 0;font-size:46px;line-height:1;font-weight:800;color:{ink};{gone}">{e(big)}</td>
<td align="right" style="padding:7px 0;font-size:17px;line-height:1.25;color:{ink}">{e(kind)}</td></tr>""" for big, kind, _ in seats)
    html = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"><title>{e(subject)}</title></head>
<body style="margin:0;padding:0;background:#000000">
<div style="display:none;max-height:0;overflow:hidden">{e(f"{day}, {at}. {', '.join(big for big, _, _ in seats)} at {o['venue']}.")}</div>
{table} bgcolor="#000000" style="background:#000000;font-family:'Anek Latin','Helvetica Neue',Helvetica,Arial,sans-serif"><tr><td align="center" style="padding:28px 16px 40px">
{table} style="max-width:460px;text-align:left">
<tr><td style="padding-bottom:30px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="background:#f3c11b;padding:4px"><div style="border:2px solid #000000;padding:4px 12px;font-size:18px;line-height:1.2;font-weight:700;color:#000000">Standpoint</div></td></tr></table></td></tr>
<tr><td style="font-size:40px;line-height:1;font-weight:800;letter-spacing:-1px;color:#ffffff">{heading}</td></tr>
<tr><td style="font-size:18px;line-height:1.4;padding:10px 0 26px;color:#e5e5e5">{e(intro)}</td></tr>
<tr><td style="background:{paper};color:{ink};padding:22px 22px 14px">
<div style="font-size:28px;line-height:1.08;font-weight:800;letter-spacing:-0.5px;{gone}">{e(o['title'])}</div>
<div style="font-size:18px;line-height:1.35;font-weight:600;padding-top:12px">{day}, {at}</div>
<div style="font-size:17px;line-height:1.35">{e(where)}</div></td></tr>
{tear}
<tr><td style="background:{paper};padding:6px 22px 8px">{table}>{rows}</table></td></tr>
{tear}
<tr><td style="background:{paper};padding:8px 22px 18px">{table}><tr><td style="font-size:18px;font-weight:600;color:{ink}">{total}</td><td align="right" style="font-size:18px;font-weight:800;color:{ink}">{money}</td></tr></table></td></tr>
<tr><td style="padding-top:22px">{table}><tr><td align="center" bgcolor="#ecd9b4" style="background:#ecd9b4"><a href="{e(link)}" style="display:block;padding:16px 20px;font-size:18px;line-height:1.2;font-weight:700;color:{ink};text-decoration:none">{e(go)}</a></td></tr></table></td></tr>
<tr><td style="padding:16px 0 10px;font-size:16px;line-height:1.9">{" &nbsp; ".join(f'<a href="{e(to)}" style="color:#ffffff;white-space:nowrap">{name}</a>' for name, to in links)}</td></tr>
{"".join(f'<tr><td style="padding:14px 0 0;font-size:16px;line-height:1.45;color:#d4d4d4"><strong style="color:#ffffff">{name}</strong><br>{e(say)}</td></tr>' for name, say in notes)}
<tr><td style="padding-top:32px;font-size:13px;line-height:1.5;color:#a3a3a3">{small}</td></tr>
</table></td></tr></table></body></html>"""
    return {"subject": subject, "text": text, "html": html}
