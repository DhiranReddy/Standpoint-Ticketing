"""Sends thousands of simulated buyers at one match, then checks that no seat was sold twice.

    createdb standpoint_rush
    api/.venv/bin/python tools/rush.py --buyers 5000

Needs k6. It uses its own database, whose name must contain "rush", and its own copy of the API, so it never touches the site you're running.
"""
import argparse
import hashlib
import json
import os
import re
import secrets
import subprocess
import sys
import tempfile
import threading
import time
from http.server import ThreadingHTTPServer
from pathlib import Path

import psycopg

import fake_razorpay

ROOT = Path(__file__).resolve().parent.parent
PORT, MONEY = 8020, 8019
SECRET = "rush-webhook-secret"

ask = argparse.ArgumentParser()
ask.add_argument("--buyers", type=int, default=5000)
ask.add_argument("--over", type=int, default=30, help="seconds in which they all arrive")
ask.add_argument("--workers", type=int, default=4)
ask.add_argument("--sold", type=int, default=0, help="seats already gone when they arrive, to try the end of a sale in a minute")
ask.add_argument("--db", default="postgresql://localhost:5432/standpoint_rush")
ask.add_argument("--ground", default="bengaluru-cricket")
args = ask.parse_args()
assert "rush" in args.db.rsplit("/", 1)[-1], "this empties the database, so its name must contain 'rush'"


class Money(ThreadingHTTPServer):
    request_queue_size = 512
    daemon_threads = True


def ready():
    """Every worker sets up the tables as it starts, so wait for the last one."""
    for _ in range(120):
        if Path(log.name).read_text().count("Application startup complete") == args.workers:
            return
        time.sleep(0.5)
    sys.exit(f"The API didn't start: {log.name}")


fake_razorpay.Handler.log_message = lambda *_: None
threading.Thread(target=Money(("127.0.0.1", MONEY), fake_razorpay.Handler).serve_forever, daemon=True).start()
folder = tempfile.mkdtemp(prefix="rush-")
log = open(f"{folder}/api.log", "w")
env = os.environ | {"DATABASE_URL": args.db, "TMDB_API_KEY": "", "RAZORPAY_KEY_ID": "rzp_test_local", "RAZORPAY_WEBHOOK_SECRET": SECRET, "RAZORPAY_API": f"http://127.0.0.1:{MONEY}/v1"}
# One port each, and buyers dealt out evenly, as a load balancer would. Sharing one port, a Mac gives most of the crowd to one worker.
ports = range(PORT, PORT + args.workers)
apis = [subprocess.Popen([sys.executable, "-m", "uvicorn", "main:app", "--port", str(p), "--no-access-log", "--timeout-keep-alive", "75"], cwd=ROOT / "api", env=env, stdout=log, stderr=log) for p in ports]
try:
    ready()
    with psycopg.connect(args.db) as db:
        db.execute("TRUNCATE users, lines CASCADE")
        show = db.execute("SELECT s.id FROM shows s JOIN venues v ON v.slug = s.venue WHERE v.model = %s AND s.starts_at > now() + interval '1 hour' ORDER BY s.starts_at LIMIT 1", (args.ground,)).fetchone()[0]
        db.execute("UPDATE shows SET on_sale_at = NULL WHERE id = %s", (show,))
        tokens = [secrets.token_urlsafe(24) for _ in range(args.buyers)]
        # Signed in beforehand, as people are before a big sale. Hashing 5,000 passwords is a different test.
        ids = [r[0] for r in db.execute("INSERT INTO users (name, email, password) SELECT 'Buyer ' || n, 'b' || n || '@example.com', 'x' FROM generate_series(1, %s) n RETURNING id", (args.buyers,))]
        with db.cursor() as c:
            c.executemany("INSERT INTO sessions VALUES (%s, %s, now() + interval '1 day')", [(hashlib.sha256(t.encode()).digest(), i) for t, i in zip(tokens, ids)])
        rows: dict[str, list[str]] = {}
        for (seat,) in db.execute("SELECT seat FROM seats WHERE model = %s ORDER BY price DESC, seat", (args.ground,)):
            rows.setdefault(re.sub(r"\d+$", "", seat), []).append(seat)
        if args.sold:
            someone = db.execute("INSERT INTO users (name, email, password) VALUES ('Early', 'early@example.com', 'x') RETURNING id").fetchone()[0]
            db.execute("""WITH gone AS (SELECT seat FROM seats WHERE model = %s ORDER BY random() LIMIT %s),
                          o AS (INSERT INTO orders (user_id, show_id, seats, amount, state, expires_at) SELECT %s, %s, array_agg(seat), 0, 'paid', now() FROM gone RETURNING id, seats),
                          t AS (INSERT INTO tickets (order_id, seat) SELECT id, unnest(seats) FROM o)
                          INSERT INTO show_seats SELECT %s, unnest(seats), id, NULL FROM o""", (args.ground, args.sold, someone, show, show))
        db.commit()
        db.autocommit = True
        db.execute("ANALYZE")
    runs = [sorted(r, key=lambda s: int(re.search(r"\d+$", s)[0])) for r in rows.values() if len(r) > 5]
    Path(folder, "tokens.json").write_text(json.dumps(tokens))
    Path(folder, "rows.json").write_text(json.dumps(runs))
    began = time.time()
    subprocess.run(["k6", "run", "--quiet", "--no-usage-report", *(f"-e{k}={v}" for k, v in {
        "APIS": ",".join(f"http://127.0.0.1:{p}" for p in ports), "SHOW": show, "BUYERS": args.buyers, "OVER": args.over, "DIR": folder, "SECRET": SECRET}.items()), str(ROOT / "tools/rush.js")])
    took = time.time() - began
    with psycopg.connect(args.db) as db:
        one = lambda q: db.execute(q, {"show": show}).fetchone()[0]  # noqa: E731
        # Counted from the tickets people hold, not from the table whose key forbids it.
        twice = one("SELECT count(*) FROM (SELECT t.seat FROM tickets t JOIN orders o ON o.id = t.order_id WHERE o.show_id = %(show)s GROUP BY t.seat HAVING count(*) > 1) x")
        tickets = one("SELECT count(*) FROM tickets t JOIN orders o ON o.id = t.order_id WHERE o.show_id = %(show)s")
        owed = one("SELECT coalesce(sum(cardinality(seats)), 0) FROM orders WHERE show_id = %(show)s AND state = 'paid'")
        sold = one("SELECT count(*) FROM show_seats WHERE show_id = %(show)s AND held_until IS NULL")
        refunds = one("SELECT count(*) FROM payments WHERE state <> 'kept'")
        early = one("SELECT count(*) FROM line a JOIN line b ON b.show_id = a.show_id AND b.place > a.place AND b.let_in_at < a.let_in_at WHERE a.show_id = %(show)s AND b.place = a.place + 1")
    m = json.loads(Path(folder, "summary.json").read_text())
    count = lambda k: int(m[k]["values"]["count"]) if k in m else 0  # noqa: E731
    print(f"\n{args.buyers:,} buyers in {took:.0f} s, {args.workers} API workers, {count('http_reqs'):,} requests ({m['http_reqs']['values']['rate']:.0f} a second)")
    for k, name in (("hold_ms", "Hold a seat"), ("line_ms", "Ask the line"), ("seats_ms", "Load the seats"), ("waited_ms", "Time in line")):
        v = m[k]["values"]
        print(f"  {name:15} half within {v['med']:,.0f} ms, 95% within {v['p(95)']:,.0f} ms, 99% within {v['p(99)']:,.0f} ms, slowest {v['max']:,.0f} ms")
    print(f"  waited in line {count('queued'):,}, held {count('held'):,}, beaten to a seat {count('beaten'):,}, paid {count('paid'):,}, gave up {count('gave_up'):,}, failed requests {count('broke'):,}")
    print(f"  seats sold {sold:,}, tickets {tickets:,}, seats paid for {owed:,}, sold twice {twice}, let in out of turn {early}, refunds {refunds}")
    passed = {"no seat sold twice": twice == 0, "every paid seat has one ticket": tickets == owed == sold, "in arrival order": early == 0,
              "95% of holds within 300 ms": m["hold_ms"]["values"]["p(95)"] < 300, "no failed requests": count("broke") == 0}
    print("  " + ", ".join(f"{'PASS' if ok else 'FAIL'}: {k}" for k, ok in passed.items()) + f"\n  logs in {folder}")
    sys.exit(not all(passed.values()))
finally:
    for api in apis:
        api.terminate()
    for api in apis:
        try:
            api.wait(10)
        except subprocess.TimeoutExpired:
            api.kill()
