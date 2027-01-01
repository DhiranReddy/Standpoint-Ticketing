import { tidy } from "@/lib/oops";

const MOST = 30;
let minute = 0;
let heard = 0;

/** Errors from people's browsers, written to the log next to the server's own. */
export async function POST(request: Request) {
  // ponytail: counts in memory, for everybody together. Fine for one server, and a flood is all it has to stop.
  const now = Math.floor(Date.now() / 60_000);
  if (now !== minute) [minute, heard] = [now, 0];
  if (++heard > MOST) return new Response(null, { status: 429 });
  if (Number(request.headers.get("content-length") ?? Infinity) > 20_000) return new Response(null, { status: 413 });
  const line = tidy(await request.json().catch(() => null), request.headers.get("user-agent") ?? "");
  if (!line) return new Response(null, { status: 400 });
  console.error(line);
  return new Response(null, { status: 204 });
}
