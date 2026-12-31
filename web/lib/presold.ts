const bytes = new TextEncoder();

/** The same number from 0 to 1 for the same text, here and in api/booking.py: FNV-1a, then stirred so that neighbours differ. */
function scramble(text: string) {
  let h = 0x811c9dc5;
  for (const b of bytes.encode(text)) h = Math.imul(h ^ b, 0x01000193);
  for (const [shift, times] of [[16, 0x85ebca6b], [13, 0xc2b2ae35], [16, 1]]) h = Math.imul(h ^ (h >>> shift), times);
  return (h >>> 0) / 2 ** 32;
}

/** Seats somebody made up already has. The API refuses the same ones; see presold in api/booking.py. */
export function presold(show: number, seats: { id: string }[]) {
  const rows = new Map<string, { together: number; from: number; busy: number; groups: boolean[] }>();
  return seats.filter(({ id }) => {
    const row = id.replace(/\d+$/, "");
    let r = rows.get(row);
    if (!r) {
      const together = 2 + Math.floor(scramble(`${show}/${row}/size`) * 3);
      rows.set(row, (r = { together, from: Math.floor(scramble(`${show}/${row}/from`) * together), busy: 0.08 + 0.34 * scramble(`${show}/${row.split("-")[0]}`), groups: [] }));
    }
    const group = Math.floor((Number(id.slice(row.length)) + r.from) / r.together);
    return (r.groups[group] ??= scramble(`${show}/${row}/${group}`) < r.busy);
  }).map((s) => s.id);
}
