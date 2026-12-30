"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { buildSeats, sampleSold, viewFrom, type Hall, type Seat, type View } from "@/lib/venue";
import SeatMap from "./seat-map";

const Hall3D = dynamic(() => import("./hall-3d"), {
  ssr: false,
  loading: () => <p className="grid h-full place-items-center text-sm text-neutral-300">Opening the hall…</p>,
});

const MAX_SEATS = 4;
const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

let webgl: boolean | undefined;
const hasWebGL = () => (webgl ??= !!document.createElement("canvas").getContext("webgl2"));
const never = () => () => {};

function verdict(v: View): string {
  if (v.lookUp > 32) return "Very close. You'll be looking up for the whole film.";
  if (v.offCentre > 22) return "Off to one side, so the picture will look slanted.";
  if (v.screenAngle > 60) return "Close and immersive. You'll turn your head to follow the action.";
  if (v.screenAngle < 40) return "Further back, with the whole picture in one glance.";
  return "The picture fills your view without any strain.";
}

export default function SeatPicker({ hall, film }: { hall: Hall; film: string }) {
  const seats = useMemo(() => buildSeats(hall), [hall]);
  const sold = useMemo(() => sampleSold(seats), [seats]);
  const can3D = useSyncExternalStore(never, hasWebGL, () => true);
  const [wantMap, setWantMap] = useState(false);
  const [seated, setSeated] = useState<Seat | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const showMap = wantMap || !can3D;

  useEffect(() => {
    const leave = (e: globalThis.KeyboardEvent) => e.key === "Escape" && setSeated(null);
    window.addEventListener("keydown", leave);
    return () => window.removeEventListener("keydown", leave);
  }, []);

  const mine = picked.map((id) => seats.find((s) => s.id === id)!);
  const total = mine.reduce((sum, s) => sum + s.price, 0);
  const view = seated && viewFrom(seated, hall);
  const isMine = !!seated && picked.includes(seated.id);
  const isTaken = !!seated && sold.has(seated.id);
  const full = picked.length === MAX_SEATS;
  const toggle = (id: string) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < MAX_SEATS ? [...p, id] : p));

  const tab = (on: boolean) =>
    `min-h-9 rounded-md px-3 text-sm ${on ? "bg-white text-neutral-950 shadow-sm" : "text-neutral-600 hover:text-neutral-950"}`;

  return (
    <div className="flex h-dvh flex-col bg-white text-neutral-950">
      <header className="flex items-center justify-between gap-4 border-b border-neutral-200 px-4 py-3 md:px-6">
        <div className="min-w-0">
          <h1 className="truncate text-base font-semibold tracking-tight">{film}</h1>
          <p className="truncate text-sm text-neutral-600">{hall.name}</p>
        </div>
        {can3D && (
          <div role="group" aria-label="How to show the hall" className="flex shrink-0 rounded-lg bg-neutral-100 p-1">
            <button type="button" aria-pressed={!showMap} className={tab(!showMap)} onClick={() => setWantMap(false)}>3D hall</button>
            <button type="button" aria-pressed={showMap} className={tab(showMap)} onClick={() => setWantMap(true)}>Seat map</button>
          </div>
        )}
      </header>

      <main className="flex min-h-0 flex-1 flex-col md:flex-row">
        <div className="relative min-h-0 flex-[1.35] bg-[#0b0c0f] md:flex-1">
          {showMap ? (
            <SeatMap hall={hall} seats={seats} sold={sold} picked={picked} seated={seated} onSeat={setSeated} />
          ) : (
            <div
              data-hall
              tabIndex={0}
              role="application"
              aria-label="3D hall. Once seated, use the arrow keys to look around and Escape to leave. The seat map lists every seat."
              className="absolute inset-0 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#52a8ff]"
            >
              <Hall3D hall={hall} seats={seats} sold={sold} picked={picked} seated={seated} onSeat={setSeated} />
              {seated ? (
                <button
                  type="button"
                  onClick={() => setSeated(null)}
                  className="absolute left-4 top-4 min-h-11 rounded-lg bg-white px-4 text-sm font-medium text-neutral-950 hover:bg-neutral-200"
                >
                  Back to the hall
                </button>
              ) : null}
              <p className="pointer-events-none absolute bottom-3 left-3 rounded-md bg-neutral-950/80 px-2.5 py-1.5 text-sm text-white">
                {seated ? "Drag to look around" : "Drag to turn the hall. Tap a seat to sit in it."}
              </p>
            </div>
          )}
        </div>

        <aside className="flex min-h-0 flex-1 flex-col overflow-y-auto border-t border-neutral-200 p-4 md:w-90 md:flex-none md:border-t-0 md:border-l md:p-6">
          <div aria-live="polite">
            {seated && view ? (
              <>
                <div className="flex items-start justify-between">
                  <div>
                    <h2 className="text-3xl font-semibold tracking-tight">{seated.id}</h2>
                    <p className="mt-1 text-sm text-neutral-600">
                      {seated.section}, {rupees.format(seated.price)}
                    </p>
                  </div>
                  <p className="text-right">
                    <span className="text-3xl font-semibold tabular-nums tracking-tight">{view.score}</span>
                    <span className="mt-1 block text-sm text-neutral-600">View out of 100</span>
                  </p>
                </div>
                <p className="mt-3 text-sm">{verdict(view)}</p>
                <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
                  {[
                    ["Screen width", `${Math.round(view.screenAngle)}°`],
                    ["Off centre", `${Math.round(view.offCentre)}°`],
                    ["Distance", `${Math.round(view.distance)} m`],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-neutral-600">{k}</dt>
                      <dd className="font-medium tabular-nums">{v}</dd>
                    </div>
                  ))}
                </dl>
                <button
                  type="button"
                  disabled={isTaken || (full && !isMine)}
                  onClick={() => toggle(seated.id)}
                  className={`mt-4 min-h-11 w-full rounded-lg px-4 text-sm font-medium disabled:bg-neutral-100 disabled:text-neutral-600 ${isMine ? "border border-neutral-300 hover:bg-neutral-50" : "bg-neutral-950 text-white hover:bg-neutral-800"}`}
                >
                  {isTaken ? "Already taken" : isMine ? "Remove seat" : full ? "Four seats is the limit" : `Add ${seated.id}`}
                </button>
              </>
            ) : (
              <>
                <h2 className="text-xl font-semibold tracking-tight">See it from the seat first</h2>
                <p className="mt-1 text-sm text-neutral-600">Try a few seats, then compare up to four.</p>
                <ul className="mt-4 flex gap-5 text-sm">
                  {[["Free", "bg-white border border-neutral-400"], ["Taken", "bg-neutral-600"], ["Yours", "bg-[#0070f3]"]].map(([k, c]) => (
                    <li key={k} className="flex items-center gap-2"><span aria-hidden className={`size-3 rounded-sm ${c}`} />{k}</li>
                  ))}
                </ul>
              </>
            )}
          </div>

          {mine.length > 0 && (
            <section className="mt-6 border-t border-neutral-200 pt-4">
              <h2 className="text-sm font-semibold">Your seats</h2>
              <ul className="mt-1">
                {mine.map((s) => (
                  <li key={s.id} className="flex items-center gap-2 border-b border-neutral-100 text-sm">
                    <button type="button" onClick={() => setSeated(s)} className="flex min-h-11 flex-1 items-center justify-between gap-3 text-left hover:underline">
                      <span className="w-10 font-medium">{s.id}</span>
                      <span className="flex-1 text-neutral-600">View {viewFrom(s, hall).score}</span>
                      <span className="tabular-nums">{rupees.format(s.price)}</span>
                    </button>
                    <button type="button" aria-label={`Remove ${s.id}`} onClick={() => toggle(s.id)} className="size-11 text-lg text-neutral-500 hover:text-neutral-950">×</button>
                  </li>
                ))}
              </ul>
              <p className="flex justify-between py-3 text-sm font-semibold">
                <span>Total</span>
                <span className="tabular-nums">{rupees.format(total)}</span>
              </p>
            </section>
          )}
          <p className="mt-auto pt-6 text-xs text-neutral-600">Demo hall. Taken seats are sample data, and booking isn&apos;t open yet.</p>
        </aside>
      </main>
    </div>
  );
}
