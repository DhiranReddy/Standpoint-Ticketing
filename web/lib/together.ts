import type { Seat } from "./venue";

/** What "somewhere else" means: another row of a hall, or another block of a ground. H11 is in H, P1-3-C12 is in P1-3. */
export const place = ({ id }: Seat) => (id.includes("-") ? id.slice(0, id.lastIndexOf("-")) : id.replace(/\d+$/, ""));

type Ask = {
  /** In the order they were built: along each row. */
  seats: Seat[];
  gone: Set<string>;
  count: number;
  /** The most to pay for one seat. */
  most: number;
  score: (s: Seat) => number;
  /** Places already shown. */
  skip: Set<string>;
};

/** The best free seats side by side. A group is as good as its worst seat, and the cheaper of two equals wins. */
export function together({ seats, gone, count, most, score, skip }: Ask): Seat[] | null {
  let best: { from: number; worst: number } | null = null;
  let run: number[] = [];
  let last: Seat | null = null;
  seats.forEach((s, i) => {
    const beside = last && s.row === last.row && s.number === last.number + 1 && Math.hypot(s.x - last.x, s.z - last.z) < s.width * 1.5;
    if (!beside) run = [];
    last = s;
    if (s.price > most || gone.has(s.id) || skip.has(place(s))) return void (run = []);
    run.push(score(s));
    if (run.length < count) return;
    const worst = Math.min(...run.slice(-count));
    if (!best || worst > best.worst || (worst === best.worst && s.price < seats[best.from].price)) best = { from: i - count + 1, worst };
  });
  const found = best as { from: number } | null;
  return found && seats.slice(found.from, found.from + count);
}
