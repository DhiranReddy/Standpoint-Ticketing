import type { Listings } from "./api";

const indianDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" });

/** What's left of a list that may be hours old: no shows that have started, and no days without any. */
export function upcoming(l: Listings, now: number): Listings {
  const events = l.events
    .map((e) => ({ ...e, venues: e.venues.map((v) => ({ ...v, shows: v.shows.filter((s) => Date.parse(s.starts_at) > now) })).filter((v) => v.shows.length) }))
    .filter((e) => e.venues.length);
  const today = indianDay.format(now);
  return { ...l, events, days: l.days.filter((d) => d >= today && (events.length || d !== l.day)) };
}
