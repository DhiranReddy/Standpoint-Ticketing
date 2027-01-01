/**
 * Asks again while nobody is there. The free API sleeps when it's quiet, and for a minute or two
 * after that the host answers 502 at once instead of waking it. Only for reading: a second ask must be harmless.
 */
export async function patient(ask: () => Promise<Response>, wait = 30_000, gap = 2_000): Promise<Response> {
  const until = Date.now() + wait;
  for (;;) {
    const last = Date.now() + gap > until;
    try {
      const r = await ask();
      if (last || ![502, 503, 504].includes(r.status)) return r;
    } catch (e) {
      if (last) throw e;
    }
    await new Promise((done) => setTimeout(done, gap));
  }
}
