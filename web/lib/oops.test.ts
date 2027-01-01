import { expect, test } from "vitest";
import { tidy } from "./oops";

test("says what broke, on which kind of page, in one line", () => {
  expect(tidy({ message: "x is undefined", stack: "TypeError: x\n    at Seat (https://s.test/_next/a.js:1:2)", page: "/show/2907" }, "Firefox/140"))
    .toBe("Browser error on /show/…: x is undefined | TypeError: x at Seat (https://s.test/_next/a.js:1:2) | Firefox/140");
});
test("never keeps a ticket code, an address's question part or a fake log line", () => {
  const line = tidy({ message: "bad /door/secret-code\n12:00 ERROR faked", stack: "at https://s.test/tickets/abc-123?next=me@x.com", page: "/door/secret-code?a=b" }, "x\ny")!;
  for (const word of ["secret", "abc-123", "me@", "\n"]) expect(line).not.toContain(word);
  expect(line).toContain("on /door/…");
});
test("leaves out what isn't a report, and keeps long ones short", () => {
  for (const odd of [null, 3, "x", {}, { message: 4, page: "/" }]) expect(tidy(odd, "")).toBeNull();
  expect(tidy({ message: "m".repeat(9000), stack: "s".repeat(9000), page: "/p".repeat(5000) }, "a".repeat(9000))!.length).toBeLessThan(2000);
});
