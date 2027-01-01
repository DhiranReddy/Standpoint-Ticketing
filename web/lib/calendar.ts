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

/** A booking as a calendar file (RFC 5545), which every calendar app opens. */
export function calendar(o: Pick<Bought, "id" | "title" | "starts_at" | "venue" | "area" | "seats" | "minutes" | "kind">, site: string) {
  const start = new Date(o.starts_at);
  const minutes = o.kind === "movie" ? (o.minutes ?? 150) : LASTS[o.kind];
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Standpoint//EN", "BEGIN:VEVENT",
    `UID:${o.id}@standpoint`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(new Date(+start + minutes * 60_000))}`,
    `SUMMARY:${safe(o.title)}`, `LOCATION:${safe(`${o.venue}, ${o.area}`)}`,
    `DESCRIPTION:${safe(`${o.seats.length === 1 ? "Seat" : "Seats"} ${o.seats.join(", ")}. A demo booking: these tickets won't get you in.\nYour tickets: ${site}/tickets`)}`,
    "END:VEVENT", "END:VCALENDAR", "",
  ].map(fold).join("\r\n");
}
