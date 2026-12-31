"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function DeleteAccount({ email }: { email: string }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const remove = async () => {
    setBusy(true);
    setProblem("");
    const r = await fetch("/api/me", { method: "DELETE" }).catch(() => null);
    if (r?.ok) {
      router.replace("/privacy?deleted=1#delete");
      // Pages already visited still have their name on.
      return router.refresh();
    }
    setProblem(r?.status === 409 ? (await r.json()).detail : r?.status === 401 ? "You've been signed out. Sign in again to delete your account." : "That didn't go through, so your account is still here. Try again.");
    setBusy(false);
  };

  if (!asking) return <button type="button" onClick={() => setAsking(true)} className="mt-4 min-h-12 px-5 text-lg font-bold outline-1 -outline-offset-1 outline-neutral-400 hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-white">Delete my account</button>;
  return (
    <div role="group" aria-label="Delete your account" className="mt-4 border-l-4 border-board pl-4">
      <p>Delete the account for {email}? You&apos;ll be signed out everywhere and lose your past tickets. This can&apos;t be undone.</p>
      <div className="mt-3 flex flex-wrap gap-3">
        <button type="button" autoFocus disabled={busy} onClick={() => setAsking(false)} className="min-h-12 bg-blank px-5 text-lg font-bold text-ink outline-offset-2 hover:bg-white focus-visible:outline-2 focus-visible:outline-white disabled:opacity-70">Keep it</button>
        <button type="button" disabled={busy} onClick={remove} className="min-h-12 px-5 text-lg font-bold outline-1 -outline-offset-1 outline-neutral-400 hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-white disabled:opacity-70">{busy ? "Deleting…" : "Delete for good"}</button>
      </div>
      <p role="alert" className="mt-3 font-semibold text-recliner empty:hidden">{problem}</p>
    </div>
  );
}
