const clean = (words: unknown, most: number) =>
  (typeof words === "string" ? words : "")
    .slice(0, most * 2)
    .replace(/\/(door|tickets)\/[^\s/?#:)]+/g, "/$1/…") // whoever has the code has the ticket
    .replace(/[?#][^\s:)]*/g, "")
    .replace(/[\s\p{Cc}]+/gu, " ")
    .trim()
    .slice(0, most);

/** One log line about an error in somebody's browser: what broke and where, never who. Null if it isn't a report. */
export function tidy(report: unknown, browser: string): string | null {
  const { message, stack, page } = (report ?? {}) as Record<string, unknown>;
  const what = clean(message, 300);
  if (!what) return null;
  const [, first, more] = clean(page, 200).split("/");
  return [`Browser error on /${(first ?? "").slice(0, 20)}${more ? "/…" : ""}: ${what}`, clean(stack, 900), clean(browser, 200)].filter(Boolean).join(" | ");
}

let sent = 0;
/** Tells the server about an error in this browser. A few are enough to know. */
export function tell(error: unknown) {
  const { message, stack } = error instanceof Error ? error : { message: String(error), stack: "" };
  // The first is another site's script, and the second is harmless.
  if (/^Script error|ResizeObserver loop/.test(message) || ++sent > 3) return;
  navigator.sendBeacon?.("/oops", JSON.stringify({ message, stack, page: location.pathname }));
}
