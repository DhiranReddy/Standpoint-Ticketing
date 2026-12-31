"use client";

import { useState } from "react";
import { clock, longDay } from "@/lib/when";

export default function LetIn({ code, usedAt, cancelled }: { code: string; usedAt: string | null; cancelled: boolean }) {
  const [result, setResult] = useState<"in" | "used" | "cancelled" | "failed" | null>(null);
  const [busy, setBusy] = useState(false);

  if (result === "in") return <p role="status" className="mt-6 bg-[#1c5c33] px-4 py-4 text-2xl font-bold text-white">Let them in</p>;
  if (cancelled || result === "cancelled") return <p role="alert" className="mt-6 bg-[#8a0f1b] px-4 py-4 text-2xl leading-tight font-bold text-white">Cancelled. Don&apos;t let them in</p>;
  if (usedAt || result === "used") {
    return <p role="alert" className="mt-6 bg-[#8a0f1b] px-4 py-4 text-2xl leading-tight font-bold text-white">Already used{usedAt ? ` ${longDay(usedAt)}, ${clock(usedAt)}` : ""}</p>;
  }
  return (
    <>
      <button
        type="button"
        disabled={busy}
        className="mt-6 min-h-14 w-full bg-ink px-4 text-xl font-semibold text-white hover:bg-black disabled:opacity-70"
        onClick={async () => {
          setBusy(true);
          const r = await fetch(`/api/door/${code}`, { method: "POST" }).catch(() => null);
          setResult(r?.ok ? "in" : r?.status === 409 ? ((await r.json()).detail.includes("cancelled") ? "cancelled" : "used") : "failed");
          setBusy(false);
        }}
      >
        Check this ticket in
      </button>
      {result === "failed" && <p role="alert" className="mt-3 font-semibold text-[#8a0f1b]">That didn&apos;t go through. Try again.</p>}
    </>
  );
}
