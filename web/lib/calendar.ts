import type { Bought } from "./api";
import { LASTS } from "./stadium";

const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d+/g, "");
const safe = (s: string) => s.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");

/** Lines may be 75 bytes long. Longer ones carry on after a space on the next. */
function fold(line: string) {
  let out = "";
  let used = 0;
  for (const letter of line) {
    const size = new TextEncoder().encode(letter).length;
    if (used + size > 75) {
      out += "\r\n ";
      used = 1;
    }
    out += letter;
    used += size;
  }
  return out;
}

type Booking = Pick<Bought, "id" | "title" | "starts_at" | "venue" | "area" | "seats" | "minutes" | "kind">;

function event(o: Booking, site: string) {
  const start = new Date(o.starts_at);
  const minutes = o.kind === "movie" ? (o.minutes ?? 150) : LASTS[o.kind];
  return {
    from: stamp(start), to: stamp(new Date(+start + minutes * 60_000)), where: `${o.venue}, ${o.area}`,
    details: `${o.seats.length === 1 ? "Seat" : "Seats"} ${o.seats.join(", ")}. A demo booking: these tickets won't get you in.\nYour tickets: ${site}/tickets`,
  };
}

/** Opens Google Calendar with the booking filled in. write in api/mail.py makes the same link. */
export function googleCalendar(o: Booking, site: string) {
  const { from, to, where, details } = event(o, site);
  return `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: "TEMPLATE", text: o.title, dates: `${from}/${to}`, location: where, details })}`;
}

/** A booking as a calendar file (RFC 5545), which every calendar app opens. */
export function calendar(o: Booking, site: string) {
  const { from, to, where, details } = event(o, site);
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Standpoint//EN", "BEGIN:VEVENT",
    `UID:${o.id}@standpoint`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${from}`, `DTEND:${to}`,
    `SUMMARY:${safe(o.title)}`, `LOCATION:${safe(where)}`,
    `DESCRIPTION:${safe(details)}`,
    "END:VEVENT", "END:VCALENDAR", "",
  ].map(fold).join("\r\n");
}
