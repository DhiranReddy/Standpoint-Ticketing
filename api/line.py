"""The waiting line for a busy show. People go in as others leave, in the order they came.

A place is just a number, and `lines.let_in` is the last number called, so nobody can be let in out of turn.
"""
import os
from datetime import timedelta

# How many people may choose seats for one show at the same time.
ROOM = int(os.environ.get("ROOM", 500))
# A turn is long enough to choose, hold for five minutes and pay.
STAY = timedelta(minutes=10)
# Someone not heard from for this long has left. Browsers slow a hidden page to one request a minute.
AWAY = timedelta(seconds=90)

LOOK = """SELECT l.place - s.let_in AS waiting, l.let_in_at, s.moved_at < now() - interval '0.5 seconds' AS due
          FROM line l JOIN lines s ON s.show_id = l.show_id
          WHERE l.show_id = %s AND l.user_id = %s AND (l.let_in_at IS NULL OR l.let_in_at > now() - %s)"""


def look(db, show_id: int, user_id: int):
    return db.execute(LOOK, (show_id, user_id, STAY)).fetchone()


def call_next(db, show_id: int):
    """Lets in as many as there's room for. The caller holds the lock on this show's line.

    clock_timestamp, not now: the caller may have waited for that lock.
    """
    db.execute(
        """WITH room AS (
             SELECT s.let_in, clock_timestamp() AS at, least(s.last, s.let_in + greatest(0, %(room)s - (
               SELECT count(*) FROM line WHERE show_id = s.show_id AND place <= s.let_in AND let_in_at > now() - %(stay)s AND seen_at > now() - %(away)s))) AS upto
             FROM lines s WHERE s.show_id = %(show)s),
           called AS (UPDATE line SET let_in_at = room.at, seen_at = room.at FROM room WHERE show_id = %(show)s AND place > room.let_in AND place <= room.upto)
           UPDATE lines SET let_in = room.upto, moved_at = room.at FROM room WHERE show_id = %(show)s""",
        {"show": show_id, "room": ROOM, "stay": STAY, "away": AWAY})


def join(db, show_id: int, user_id: int) -> int | None:
    """Your number from the front, or None if you're in. Asking again keeps your place. Commit soon after: this can lock the line."""
    me = look(db, show_id, user_id)
    if not me:
        db.execute("INSERT INTO lines (show_id) VALUES (%s) ON CONFLICT DO NOTHING", (show_id,))
        db.execute("SELECT 1 FROM lines WHERE show_id = %s FOR UPDATE", (show_id,))
        # Another tab may have joined while this one waited.
        if not look(db, show_id, user_id):
            db.execute(
                """WITH mine AS (UPDATE lines SET last = last + 1 WHERE show_id = %(show)s RETURNING last)
                   INSERT INTO line (show_id, user_id, place) SELECT %(show)s, %(user)s, last FROM mine
                   ON CONFLICT (show_id, user_id) DO UPDATE SET place = excluded.place, let_in_at = NULL, seen_at = now()""",
                {"show": show_id, "user": user_id})
        call_next(db, show_id)
        me = look(db, show_id, user_id)
    elif me["waiting"] > 0 and me["due"] and db.execute("SELECT 1 FROM lines WHERE show_id = %s FOR UPDATE SKIP LOCKED", (show_id,)).fetchone():
        call_next(db, show_id)
        me = look(db, show_id, user_id)
    return me["waiting"] if me["waiting"] > 0 else None


def seen(db, show_id: int, user_id: int):
    """Still here. Written at most every 15 seconds, because open pages ask far more often."""
    db.execute("UPDATE line SET seen_at = now() WHERE show_id = %s AND user_id = %s AND seen_at < now() - interval '15 seconds'", (show_id, user_id))


def leave(db, show_id: int, user_id: int):
    """Makes room for the next person. The turn itself still stands, in case they want more seats."""
    db.execute("UPDATE line SET seen_at = '-infinity' WHERE show_id = %s AND user_id = %s", (show_id, user_id))


def again(waiting: int) -> int:
    """Seconds until it's worth asking again: often near the front, rarely at the back."""
    return min(15, 2 + waiting // 250)
