import { existsSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { HALLS, PAPER } from "@/venues/cinema";
import { buildSeats, viewFrom } from "./venue";

test("there is a small hall, a middle one and a large one", () => {
  expect(Object.values(HALLS).map((h) => buildSeats(h).length)).toEqual([243, 89, 396]);
});

describe.each(Object.entries(HALLS))("%s", (model, hall) => {
  const seats = buildSeats(hall);
  const at = (id: string) => seats.find((s) => s.id === id)!;

  test("its light was baked for these seats", () => {
    expect(hall.id).toBe(model);
    const file = `public/venues/${model}/bake.json`;
    expect(existsSync(file)).toBe(true);
    const { seats: groups } = JSON.parse(readFileSync(file, "utf8")) as { seats: { count: number; sections: string[] }[] };
    for (const g of groups) expect(g.count).toBe(seats.filter((s) => g.sections.includes(s.section)).length);
    expect(groups.flatMap((g) => g.sections).sort()).toEqual(hall.sections.map((s) => s.name).sort());
  });

  test("every class has its own ticket paper", () => {
    for (const s of hall.sections) expect(PAPER[s.name]).toBeTruthy();
  });

  test("the best seats are good, and every score is out of 100", () => {
    const scores = seats.map((s) => viewFrom(s, hall).score);
    expect(Math.max(...scores)).toBeGreaterThan(90);
    expect(Math.min(...scores)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...scores)).toBeLessThanOrEqual(100);
  });

  test("builds every seat in the config once", () => {
    const expected = hall.sections.reduce((n, s) => n + s.rows.length * s.blocks.reduce((a, b) => a + b, 0), 0);
    expect(seats).toHaveLength(expected);
    expect(new Set(seats.map((s) => s.id)).size).toBe(expected);
  });

  test("rows are centred and seats never overlap", () => {
    for (const row of new Set(seats.map((s) => s.row))) {
      const r = seats.filter((s) => s.row === row);
      expect(r[0].x + r[r.length - 1].x).toBeCloseTo(0);
      for (let i = 1; i < r.length; i++) expect(r[i].x - r[i - 1].x).toBeGreaterThanOrEqual(r[i].width - 1e-9);
    }
  });

  test("each row sits behind and above the one in front", () => {
    const firsts = [...new Set(seats.map((s) => s.row))].map((r) => at(`${r}1`));
    for (let i = 1; i < firsts.length; i++) {
      expect(firsts[i].z).toBeGreaterThan(firsts[i - 1].z);
      expect(firsts[i].y).toBeGreaterThan(firsts[i - 1].y);
    }
  });
});

test("the score matches what people prefer", () => {
  const { cinema } = HALLS;
  const seats = buildSeats(cinema);
  const score = (id: string) => viewFrom(seats.find((s) => s.id === id)!, cinema).score;
  expect(score("H11")).toBeGreaterThan(score("H1"));
  expect(score("H11")).toBeGreaterThan(score("A10"));
  expect(score("H11")).toBeGreaterThan(90);
  expect(score("H1")).toBe(score("H22"));
});
