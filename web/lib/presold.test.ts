import { expect, test } from "vitest";
import same from "./presold.json";
import { presold } from "./presold";

test("the page and the API agree on which seats were gone already", () => {
  const seats = ["H", "P1-1-C"].flatMap((row) => Array.from({ length: 24 }, (_, i) => ({ id: `${row}${i + 1}` })));
  for (const [show, gone] of Object.entries(same)) expect(presold(Number(show), seats).join(" ")).toBe(gone);
});
