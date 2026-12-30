import { expect, test } from "vitest";
import { cinema } from "@/venues/cinema";
import { buildSeats, sampleSold, viewFrom } from "./venue";

const seats = buildSeats(cinema);
const at = (id: string) => seats.find((s) => s.id === id)!;
const score = (id: string) => viewFrom(at(id), cinema).score;

test("builds every seat in the config once", () => {
  const expected = cinema.sections.reduce((n, s) => n + s.rows.length * s.blocks.reduce((a, b) => a + b, 0), 0);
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

test("the score matches what people prefer", () => {
  expect(score("H11")).toBeGreaterThan(score("H1"));
  expect(score("H11")).toBeGreaterThan(score("A10"));
  expect(score("H11")).toBeGreaterThan(90);
  expect(score("H1")).toBe(score("H22"));
  for (const s of seats) {
    const v = viewFrom(s, cinema).score;
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThanOrEqual(100);
  }
});

test("sample sales are repeatable and leave seats free", () => {
  const sold = sampleSold(seats);
  expect(sampleSold(seats)).toEqual(sold);
  expect(sold.size).toBeGreaterThan(20);
  expect(sold.size).toBeLessThan(seats.length / 2);
});
