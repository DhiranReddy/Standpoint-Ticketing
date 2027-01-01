import { expect, test } from "vitest";
import { calendar } from "./calendar";

const order = { id: "2f1db2cc", title: "Salt, Coast; a story", starts_at: "2027-01-18T14:00:00+00:00", venue: "M. Chinnaswamy Stadium", area: "Cubbon Park", seats: ["N-2-AA27", "N-2-AA28"], minutes: 124, kind: "movie" as const };
const lines = (text: string) => text.replaceAll("\r\n ", "").split("\r\n");

test("a booking becomes one calendar event, in UTC, as long as the film", () => {
  const all = lines(calendar(order, "https://example.com"));
  expect(all).toContain("DTSTART:20270118T140000Z");
  expect(all).toContain("DTEND:20270118T160400Z");
  expect(all).toContain("UID:2f1db2cc@standpoint");
  // Commas and semicolons mean something in this format.
  expect(all).toContain("SUMMARY:Salt\\, Coast\\; a story");
  expect(all.at(-2)).toBe("END:VCALENDAR");
});

test("a match lasts as long as its sport does, and a film of unknown length two and a half hours", () => {
  expect(calendar({ ...order, kind: "football", minutes: null }, "")).toContain("DTEND:20270118T155500Z");
  expect(calendar({ ...order, minutes: null }, "")).toContain("DTEND:20270118T163000Z");
});

test("no line is over 75 bytes, and no letter is cut in half", () => {
  const text = calendar({ ...order, title: "ಮಾರಿಗೆ ದಾರಿ ".repeat(8).trim() }, "https://example.com");
  for (const line of text.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  expect(lines(text)).toContain(`SUMMARY:${"ಮಾರಿಗೆ ದಾರಿ ".repeat(8).trim()}`);
});
