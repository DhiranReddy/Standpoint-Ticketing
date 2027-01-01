import { expect, test } from "vitest";
import { HALLS } from "@/venues/cinema";
import { STADIUMS } from "@/venues/stadiums";
import { buildStadium, viewOf, type StadiumSeat } from "./stadium";
import { place, together } from "./together";
import { buildSeats, viewFrom, type Seat } from "./venue";

const hall = HALLS.cinema;
const seats = buildSeats(hall);
const score = (s: Seat) => viewFrom(s, hall).score;
const ids = (found: Seat[] | null) => found?.map((s) => s.id);
const find = (count: number, { most = Infinity, gone = [] as string[], skip = [] as string[] } = {}) => together({ seats, gone: new Set(gone), count, most, score, skip: new Set(skip) });
const worst = (group: Seat[]) => Math.min(...group.map(score));

test("finds the group whose worst seat is the best there is", () => {
  const found = find(4)!;
  expect(found).toHaveLength(4);
  expect(new Set(found.map((s) => s.row)).size).toBe(1);
  for (const row of hall.sections.flatMap((s) => s.rows)) {
    const r = seats.filter((s) => s.row === row);
    for (let i = 0; i + 4 <= r.length; i++) if (r[i + 3].x - r[i].x < 3.1 * r[i].width) expect(worst(r.slice(i, i + 4))).toBeLessThanOrEqual(worst(found));
  }
});

test("never splits people across an aisle or a taken seat", () => {
  // Row H has blocks of 5, 12 and 5. With the middle one gone, six can't sit together there.
  const gone = seats.filter((s) => s.row !== "H" || (s.number > 5 && s.number < 18)).map((s) => s.id);
  expect(ids(find(5, { gone }))).toHaveLength(5);
  expect(find(6, { gone })).toBeNull();
  expect(find(4, { gone: [...gone, "H3", "H20"] })).toBeNull();
});

test("keeps to the budget, and takes the cheaper of two equal groups", () => {
  expect(find(3, { most: 180 })!.every((s) => s.price === 180)).toBe(true);
  expect(find(2, { most: 100 })).toBeNull();
  const even = together({ seats, gone: new Set(), count: 2, most: Infinity, score: () => 50, skip: new Set() })!;
  expect(even[0].price).toBe(180);
});

test("asking again moves to another row, and in a ground to another block", () => {
  const first = find(2)!;
  const second = find(2, { skip: [place(first[0])] })!;
  expect(second[0].row).not.toBe(first[0].row);
  expect(place({ id: "P1-3-AB12" } as Seat)).toBe("P1-3");
  expect(place({ id: "H11" } as Seat)).toBe("H");
});

test("works in every ground, quickly enough for a tap", () => {
  for (const ground of Object.values(STADIUMS)) {
    const all = buildStadium(ground);
    const start = performance.now();
    const found = together({ seats: all, gone: new Set(), count: 10, most: Infinity, score: (s) => viewOf(s as StadiumSeat, ground).score, skip: new Set() })!;
    const took = performance.now() - start;
    expect(new Set(found.map(place)).size).toBe(1);
    expect(found.map((s) => s.number)).toEqual(found.map((_, i) => found[0].number + i));
    expect(took).toBeLessThan(3000);
  }
});
