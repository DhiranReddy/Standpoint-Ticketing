import { expect, test } from "vitest";
import type { Listings } from "./api";
import { upcoming } from "./upcoming";

const at = (iso: string) => Date.parse(`${iso}+05:30`);
const film = (slug: string, ...times: string[]) => ({ slug, venues: [{ name: "INOX", area: "Town", shows: times.map((t, id) => ({ id, starts_at: `${t}+05:30` })) }] });
const list = (day: string | null, ...events: ReturnType<typeof film>[]) =>
  ({ kinds: ["movie"], days: ["2027-01-01", "2027-01-02", "2027-01-03"], day, events }) as unknown as Listings;

test("a copy from this morning loses the shows that have started since", () => {
  const l = upcoming(list("2027-01-01", film("a", "2027-01-01T10:00", "2027-01-01T20:00"), film("b", "2027-01-01T11:00")), at("2027-01-01T12:00"));
  expect(l.events.map((e) => [e.slug, e.venues[0].shows.length])).toEqual([["a", 1]]);
  expect(l.days).toEqual(["2027-01-01", "2027-01-02", "2027-01-03"]);
});

test("a day with nothing left goes, and so do days that are over", () => {
  expect(upcoming(list("2027-01-01", film("a", "2027-01-01T10:00")), at("2027-01-01T23:50")).days).toEqual(["2027-01-02", "2027-01-03"]);
  expect(upcoming(list("2027-01-03", film("a", "2027-01-03T10:00")), at("2027-01-02T09:00")).days).toEqual(["2027-01-02", "2027-01-03"]);
});

test("matches aren't listed by day", () => {
  const l = upcoming(list(null, film("m", "2027-01-01T10:00"), film("n", "2027-01-05T10:00")), at("2027-01-02T09:00"));
  expect(l.events.map((e) => e.slug)).toEqual(["n"]);
});
