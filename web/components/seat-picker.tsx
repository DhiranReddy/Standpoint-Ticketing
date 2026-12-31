"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { buildSeats, sampleSold, viewFrom, type Hall, type Seat, type View } from "@/lib/venue";
import SeatMap from "./seat-map";

const Hall3D = dynamic(() => import("./hall-3d"), {
  ssr: false,
  loading: () => <p className="grid h-full place-items-center text-neutral-300">Opening the hall…</p>,
});

export type Show = {
  id: number;
  film: string;
  /** Names the picture on the screen: /films/<media>-still.webp, or a video. */
  media: string;
  about: string;
  when: string;
  venueLocal: string | null;
  lang: string;
  back: string;
  city: string;
};

const MAX_SEATS = 4;
const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const PAPER: Record<string, string> = { Silver: "bg-silver", Gold: "bg-gold", Recliner: "bg-recliner" };

let webgl: boolean | undefined;
const hasWebGL = () => (webgl ??= !!document.createElement("canvas").getContext("webgl2"));
const never = () => () => {};

function verdict(v: View): string {
  if (v.lookUp > 32) return "Very close. You'll be looking up for the whole film.";
  if (v.offCentre > 22) return "Off to one side, so the picture will look slanted.";
  if (v.screenAngle > 60) return "Close to the screen. You'll turn your head to follow the action.";
  if (v.screenAngle < 40) return "Further back, with the whole picture in one glance.";
  return "The picture fills your view without any strain.";
}

export default function SeatPicker({ hall, show }: { hall: Hall; show: Show }) {
  const seats = useMemo(() => buildSeats(hall), [hall]);
  const sold = useMemo(() => sampleSold(seats, show.id), [seats, show.id]);
  const can3D = useSyncExternalStore(never, hasWebGL, () => true);
  const [wantMap, setWantMap] = useState(false);
  const [seated, setSeated] = useState<Seat | null>(null);
  const [near, setNear] = useState<Seat | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const showMap = wantMap || !can3D;

  const back = () => (seated ? setSeated(null) : setNear(null));
  useEffect(() => {
    const leave = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (seated) setSeated(null);
      else setNear(null);
    };
    window.addEventListener("keydown", leave);
    return () => window.removeEventListener("keydown", leave);
  }, [seated]);

  // On wide screens the ticket lies over the hall; the camera needs to know how much it hides.
  const ticket = useRef<HTMLElement>(null);
  const [covered, setCovered] = useState(0);
  useEffect(() => {
    const measure = () => {
      const r = ticket.current!.getBoundingClientRect();
      setCovered(window.innerWidth >= 768 ? window.innerWidth - r.left : 0);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const mine = picked.map((id) => seats.find((s) => s.id === id)!);
  const total = mine.reduce((sum, s) => sum + s.price, 0);
  const view = seated && viewFrom(seated, hall);
  const isMine = !!seated && picked.includes(seated.id);
  const isTaken = !!seated && sold.has(seated.id);
  const full = picked.length === MAX_SEATS;
  const toggle = (id: string) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < MAX_SEATS ? [...p, id] : p));

  const paper = `transition-colors duration-500 ${seated ? PAPER[seated.section] : "bg-blank"}`;
  const demo = <p className="mt-3 text-xs">Demo hall with sample sales. Booking isn&apos;t open yet.</p>;

  const tab = (on: boolean) => `min-h-11 border-b-2 text-base ${on ? "border-ivory text-white" : "border-transparent text-neutral-300 hover:text-white"}`;

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-black text-white md:block">
      <main className="relative min-h-0 flex-1 md:absolute md:inset-0">
        {showMap ? (
          <div className="absolute inset-0" style={{ right: covered }}>
            <SeatMap hall={hall} seats={seats} sold={sold} picked={picked} seated={seated} onSeat={setSeated} />
          </div>
        ) : (
          <div
            data-hall
            tabIndex={0}
            role="application"
            aria-label="3D hall. Arrow keys look around, plus and minus zoom, Escape goes back. The seat map lists every seat."
            className="absolute inset-0 outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ivory"
          >
            <Hall3D hall={hall} media={show.media} seats={seats} sold={sold} picked={picked} seated={seated} near={near} covered={covered} onSeat={setSeated} onNear={setNear} />
            {!seated && <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-linear-to-t from-black to-transparent md:hidden" />}
            {seated || near ? (
              <button type="button" onClick={back} className="absolute bottom-3 left-3 min-h-11 bg-black/75 px-4 text-base text-white hover:bg-black md:bottom-6 md:left-6">
                {seated && near ? "Back to the rows" : "Back to the hall"}
              </button>
            ) : null}
          </div>
        )}

        <header className={`pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-4 p-4 md:p-6 ${showMap ? "bg-black" : "bg-linear-to-b from-black/80 to-transparent pb-10"}`} style={{ right: covered }}>
          <div>
            <Link href={show.back} className="pointer-events-auto -mt-3 flex min-h-11 w-fit items-center text-sm underline underline-offset-4 md:text-base">All shows in {show.city}</Link>
            <h1 className="text-2xl leading-none font-bold [font-stretch:80%] md:text-4xl">{show.film}</h1>
            <p className="mt-1.5 text-sm text-neutral-200 md:text-base">{show.about}</p>
          </div>
          {can3D && (
            <div role="group" aria-label="How to show the hall" className="pointer-events-auto -mt-2 flex shrink-0 gap-4">
              <button type="button" aria-pressed={!showMap} className={tab(!showMap)} onClick={() => setWantMap(false)}>Hall</button>
              <button type="button" aria-pressed={showMap} className={tab(showMap)} onClick={() => setWantMap(true)}>Seat map</button>
            </div>
          )}
        </header>
      </main>

      <aside
        ref={ticket}
        className="relative max-h-[52dvh] shrink-0 overflow-y-auto text-ink md:absolute md:top-6 md:right-6 md:max-h-[calc(100dvh-48px)] md:w-80"
      >
        <div className={`stub-bottom px-5 pt-4 pb-3 ${paper}`}>
        <p className="flex items-baseline justify-between gap-3 leading-tight font-semibold">
          <span>{hall.name}</span>
          {show.venueLocal && <span lang={show.lang} className="shrink-0">{show.venueLocal}</span>}
        </p>
        <p className="text-sm">{show.when}</p>
        </div>

        <div aria-live="polite" className={`px-5 pt-4 pb-4 ${mine.length ? "stub-both" : "stub-top"} ${paper}`}>
          {seated && view ? (
            <>
              <div className="flex items-end justify-between">
                <h2 className="text-7xl leading-[0.8] font-extrabold tracking-tight [font-stretch:75%] md:text-8xl">{seated.id}</h2>
                <p className="text-right leading-tight">
                  <span className="block text-2xl font-bold">{rupees.format(seated.price)}</span>
                  {seated.section}
                </p>
              </div>
              <p className="mt-4 leading-snug">
                <strong>View {view.score} out of 100.</strong> {verdict(view)}
              </p>
              <p className="mt-1 hidden text-sm md:block">
                {Math.round(view.distance)} metres from the screen, which fills {Math.round(view.screenAngle)}° of your view.
              </p>
              <button
                type="button"
                disabled={isTaken || (full && !isMine)}
                onClick={() => toggle(seated.id)}
                className={`mt-3 min-h-12 w-full px-4 text-lg font-semibold disabled:bg-transparent disabled:text-ink disabled:outline-1 disabled:outline-ink/50 ${isMine ? "outline-2 -outline-offset-2 outline-ink hover:bg-ink/10" : "bg-ink text-white hover:bg-black"}`}
              >
                {isTaken ? "Already taken" : isMine ? `Give up ${seated.id}` : full ? "Four seats is the limit" : `Take ${seated.id}`}
              </button>
            </>
          ) : (
            <>
              <h2 className="text-3xl leading-none font-bold [font-stretch:80%]">{near ? "Now pick a seat" : "Sit before you book"}</h2>
              <p className="mt-2 leading-snug">
                {near ? "Drag to move along the rows. Tap a seat to see the screen from it." : "Tap any seat to see the screen from it. Take up to four."}
              </p>
              <ul className="mt-3 flex gap-5 text-sm">
                {[["Free", "bg-velvet"], ["Taken, folded up", "bg-neutral-700"], ["Yours", "bg-ivory outline-1 outline-ink/40"]].map(([k, c]) => (
                  <li key={k} className="flex items-center gap-1.5">
                    <span aria-hidden className={`h-3.5 w-3 rounded-t-[4px] rounded-b-[1px] ${c}`} />
                    {k}
                  </li>
                ))}
              </ul>
            </>
          )}
          {mine.length === 0 && demo}
        </div>

        {mine.length > 0 && (
          <section aria-label="Your seats" className={`stub-top px-5 pt-2 pb-4 ${paper}`}>
            <ul>
              {mine.map((s) => (
                <li key={s.id} className="flex items-center border-b border-ink/20">
                  <button type="button" onClick={() => setSeated(s)} className="flex min-h-11 flex-1 items-center gap-3 text-left hover:underline">
                    <span className="w-10 text-lg font-bold">{s.id}</span>
                    <span className="flex-1 text-sm">View {viewFrom(s, hall).score}</span>
                    <span className="tabular-nums">{rupees.format(s.price)}</span>
                  </button>
                  <button type="button" aria-label={`Give up ${s.id}`} onClick={() => toggle(s.id)} className="-mr-3 size-11 text-xl hover:bg-ink/10">×</button>
                </li>
              ))}
            </ul>
            <p className="flex justify-between pt-2 text-lg font-bold">
              <span>Total</span>
              <span className="tabular-nums">{rupees.format(total)}</span>
            </p>
            {demo}
          </section>
        )}
      </aside>
    </div>
  );
}
