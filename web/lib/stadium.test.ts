import { expect, test } from "vitest";
import { STADIUMS } from "@/venues/stadiums";
import { buildStadium, columns, litAt, shadeFor, sunAt, viewOf } from "./stadium";

const blr = STADIUMS["bengaluru-cricket"];
const seats = buildStadium(blr);
const from = (code: string) => seats.filter((s) => s.stand === code);
const mid = <T,>(a: T[]) => a[Math.floor(a.length / 2)];

test.each(Object.values(STADIUMS))("$id has the number of seats its config promises, each named once", (s) => {
  const all = buildStadium(s);
  expect(all).toHaveLength(s.seats);
  expect(new Set(all.map((x) => x.id)).size).toBe(s.seats);
});

test("bengaluru is within 2% of the cricket board's 33,800", () => {
  expect(Math.abs(seats.length - 33800) / 33800).toBeLessThan(0.02);
});

test.each(Object.values(STADIUMS))("$id: nobody shares a space, sits on the field, or outside the wall", (s) => {
  const all = buildStadium(s);
  for (const x of all) {
    const r = Math.hypot(x.x, x.z);
    expect(r).toBeGreaterThan(s.field.radius);
    expect(r).toBeLessThan(s.wall.radius);
  }
  const rows = Map.groupBy(all, (x) => `${x.stand}-${x.block}-${x.row}`);
  for (const row of rows.values())
    for (let i = 1; i < row.length; i++) expect(Math.hypot(row[i].x - row[i - 1].x, row[i].z - row[i - 1].z)).toBeGreaterThan(s.seatWidth - 0.01);
});

test("stands are where the map says: C north, P1 south, H east, A north-west", () => {
  const c = mid(from("C")), p = mid(from("P1")), h = mid(from("H")), a = mid(from("A"));
  expect(c.z).toBeLessThan(-60);
  expect(p.z).toBeGreaterThan(60);
  expect(h.x).toBeGreaterThan(60);
  expect(a.x).toBeLessThan(0);
  expect(a.z).toBeLessThan(0);
});

test("facing the field, seat 1 is on the left", () => {
  const row = from("P1").filter((s) => s.block === 1 && s.row === "A");
  // The south stand looks north, so left is west.
  expect(row[0].x).toBeLessThan(row.at(-1)!.x);
});

test("the sun is where an almanac says", () => {
  // Bengaluru, 21 March 2027: overhead near 12:28 pm, and due west and low by 6 pm.
  const noon = sunAt(new Date("2027-03-21T12:28:00+05:30"), 12.98, 77.6);
  expect(noon.height).toBeGreaterThan(76);
  expect(noon.height).toBeLessThan(78);
  const evening = sunAt(new Date("2027-03-21T18:00:00+05:30"), 12.98, 77.6);
  expect(evening.height).toBeGreaterThan(4);
  expect(evening.height).toBeLessThan(9);
  expect(Math.abs(evening.from - 270)).toBeLessThan(3);
  expect(sunAt(new Date("2027-03-21T20:00:00+05:30"), 12.98, 77.6).height).toBeLessThan(0);
});

test("the afternoon sun reaches the open east side and not the covered west", () => {
  const at = new Date("2027-01-15T15:30:00+05:30");
  const front = (code: string) => mid(from(code).filter((s) => s.row === "C"));
  expect(litAt(front("F"), blr, at)).toBe(true);
  expect(litAt(front("D"), blr, at)).toBe(false);
  // Under the upper tier and the roof.
  expect(litAt(mid(from("H").filter((s) => s.row === "N")), blr, at)).toBe(false);
  expect(litAt(front("F"), blr, new Date("2027-01-15T19:30:00+05:30"))).toBe(false);
});

test("shade says when the sun leaves", () => {
  const start = new Date("2027-01-15T15:30:00+05:30");
  const front = mid(from("F").filter((s) => s.row === "C"));
  expect(shadeFor(front, blr, start)).toMatch(/^In the sun until \d:\d\d pm/);
  // The west side has its back to the evening sun, but low sun gets under the east roof.
  expect(shadeFor(mid(from("D").filter((s) => s.row === "N")), blr, start)).toBe("In the shade all match.");
  expect(shadeFor(mid(from("H").filter((s) => s.row === "N")), blr, start)).toMatch(/^In the sun from 5:\d\d pm/);
  expect(shadeFor(front, blr, new Date("2027-01-15T19:30:00+05:30"))).toBe("Under the floodlights.");
});

test("the view prefers seats behind the bowler, and warns about columns", () => {
  const behind = viewOf(mid(from("P2")), blr), side = viewOf(mid(from("D")), blr);
  expect(behind.score).toBeGreaterThan(side.score);
  for (const s of seats) {
    const v = viewOf(s, blr);
    expect(v.score).toBeGreaterThanOrEqual(0);
    expect(v.score).toBeLessThanOrEqual(100);
  }
  // A seat straight behind a column has it in the way; most seats don't.
  expect(columns(blr).length).toBeGreaterThan(30);
  const blocked = seats.filter((s) => viewOf(s, blr).column).length / seats.length;
  expect(blocked).toBeGreaterThan(0.01);
  expect(blocked).toBeLessThan(0.2);
});

test("the sun never slips between two steps of a sloping roof", () => {
  // Under the west roof with the sun behind it: the only light would be a leak.
  const seat = seats.find((x) => x.id === "B-1-F10")!;
  expect(shadeFor(seat, blr, new Date("2027-01-09T15:30:00+05:30"))).toBe("In the shade all match.");
});

test("shade gives the longest spell of sun, not a stray minute later on", () => {
  // Seat H1 loses the sun at 4:45, then gets a few minutes more under the far roof near 6 pm.
  expect(shadeFor(seats.find((x) => x.id === "M4-2-H1")!, blr, new Date("2027-01-09T15:30:00+05:30"))).toBe("In the sun until 4:45 pm.");
});
