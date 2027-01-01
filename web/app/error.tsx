"use client";

import { useEffect } from "react";
import { tell } from "@/lib/oops";

export default function Problem({ error }: { error: Error & { digest?: string } }) {
  // Only the server's errors have one: it couldn't reach the API, which may just be waking up.
  const waking = !!error.digest;
  useEffect(() => {
    if (!waking) return tell(error);
    const again = setTimeout(() => location.reload(), 10_000);
    return () => clearTimeout(again);
  }, [error, waking]);
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="max-w-md">
        <h1 className="text-4xl font-bold [font-stretch:80%]">{waking ? "The ticket office is opening" : "This page isn't loading"}</h1>
        <p className="mt-2 text-lg">{waking ? "It closes when nobody has been by for a while, and takes a minute or two to open again. This page keeps trying by itself." : "Something broke on our side. Try again."}</p>
        {process.env.NODE_ENV === "development" && <p className="mt-2 text-neutral-300">Running this yourself? Check that the API is up on port 8010; the README says how to start it.</p>}
        <button type="button" onClick={() => location.reload()} className="mt-4 min-h-12 bg-blank px-6 text-lg font-semibold text-ink hover:bg-white">Try again</button>
      </div>
    </main>
  );
}
