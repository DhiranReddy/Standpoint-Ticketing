"use client";

export default function Problem({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="max-w-md">
        <h1 className="text-4xl font-bold [font-stretch:80%]">This page isn&apos;t loading</h1>
        <p className="mt-2 text-lg">We couldn&apos;t reach the ticket office. Try again in a minute.</p>
        {process.env.NODE_ENV === "development" && <p className="mt-2 text-neutral-300">Running this yourself? Check that the API is up on port 8010; the README says how to start it.</p>}
        <button type="button" onClick={() => { reset(); location.reload(); }} className="mt-4 min-h-12 bg-blank px-6 text-lg font-semibold text-ink hover:bg-white">Try again</button>
      </div>
    </main>
  );
}
