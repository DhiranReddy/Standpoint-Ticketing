import { expect, test } from "vitest";
import { STADIUMS } from "@/venues/stadiums";
import { pace } from "./race";
import { lap, nearest } from "./stadium";

test("a car stays on the road, slows for bends and takes about as long as a real one", () => {
  const s = STADIUMS["delhi-racing"];
  const round = lap(s);
  const car = pace(s.circuit!.line, round);
  let [time, slow, fast] = [0, Infinity, 0];
  for (let d = 0; d < round.length; d += 5) {
    const v = car.speed(d);
    time += 5 / v;
    [slow, fast] = [Math.min(slow, v), Math.max(fast, v)];
    const p = car.at(d);
    expect(nearest(s, p.x, p.z).away).toBeLessThan(0.01);
  }
  // The record lap there is 1:27.249, set in 2011.
  expect(time).toBeGreaterThan(75);
  expect(time).toBeLessThan(105);
  expect(slow * 3.6).toBeGreaterThan(50);
  expect(slow * 3.6).toBeLessThan(120);
  expect(fast * 3.6).toBeGreaterThan(290);
});
