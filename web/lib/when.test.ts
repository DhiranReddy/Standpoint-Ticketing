import { expect, test } from "vitest";
import { clock, length, longDay, safePath } from "./when";

test("times are shown in India, wherever the server is", () => {
  expect(clock("2027-01-08T14:00:00Z")).toBe("7:30 pm");
  expect(longDay("2027-01-08T20:00:00Z")).toMatch(/Saturday.*9 January/);
  expect(length(134)).toBe("2 hr 14 min");
});

test("signing in only ever returns to this site", () => {
  expect(safePath("/bengaluru?kind=movie")).toBe("/bengaluru?kind=movie");
  for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", "", undefined]) expect(safePath(bad)).toBe("/cities");
});
