"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { clock, longDay, rupees } from "@/lib/when";

type Props = { order: string; title: string; seats: string[]; amount: number; until: string };

export default function CancelBooking({ order, title, seats, amount, until }: Props) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const many = seats.length > 1;

  const cancel = async () => {
    setBusy(true);
    setProblem("");
    const r = await fetch(`/api/orders/${order}/cancel`, { method: "POST" }).catch(() => null);
    // Stays busy when it worked: the page is about to replace this.
    if (r?.ok) return router.refresh();
    setProblem(r?.status === 409 ? (await r.json()).detail : "That didn't go through, so your booking still stands. Try again.");
    setBusy(false);
  };

  if (!asking) {
    return (
      <p className="mt-5 flex flex-wrap items-center gap-x-4 text-neutral-300">
        <button type="button" aria-label={`Cancel your booking for ${title}`} onClick={() => setAsking(true)} className="min-h-11 text-white underline underline-offset-4">Cancel booking</button>
        <span>Full refund until {longDay(until)}, {clock(until)}.</span>
      </p>
    );
  }
  return (
    <div role="group" aria-label={`Cancel ${title}`} className="mt-5 max-w-xl border-l-4 border-board pl-4">
      <p className="text-lg leading-snug">Give up {many ? `all ${seats.length} seats` : `seat ${seats[0]}`} and get {rupees(amount)} back? {many ? "They go" : "It goes"} back on sale straight away, so this can&apos;t be undone.</p>
      <div className="mt-3 flex flex-wrap gap-3">
        <button type="button" autoFocus disabled={busy} onClick={() => setAsking(false)} className="min-h-12 bg-blank px-5 text-lg font-bold text-ink outline-offset-2 hover:bg-white focus-visible:outline-2 focus-visible:outline-white disabled:opacity-70">Keep it</button>
        <button type="button" disabled={busy} onClick={cancel} className="min-h-12 px-5 text-lg font-bold outline-1 -outline-offset-1 outline-neutral-400 hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-white disabled:opacity-70">{busy ? "Cancelling…" : `Cancel and refund ${rupees(amount)}`}</button>
      </div>
      <p role="alert" className="mt-3 font-semibold text-recliner empty:hidden">{problem}</p>
    </div>
  );
}
