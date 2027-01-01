"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { buildStadium, shadeFor, viewOf, type Stadium, type StadiumSeat, type StadiumView } from "@/lib/stadium";
import { buildSeats, viewFrom, type Hall, type Seat, type View } from "@/lib/venue";
import type { Bought, SeatStatus } from "@/lib/api";
import { openCheckout, type Receipt } from "@/lib/checkout";
import { presold } from "@/lib/presold";
import { place, together } from "@/lib/together";
import { PAPER } from "@/venues/cinema";
import { SEAT_COLOURS, SEAT_PAPER } from "@/venues/stadiums";
import SeatMap from "./seat-map";
import StadiumMap from "./stadium-map";
import TicketMachine, { type Outcome } from "./ticket-machine";

const Hall3D = dynamic(() => import("./hall-3d"), {
  ssr: false,
  loading: () => <p className="grid h-full place-items-center text-neutral-300">Opening the hall…</p>,
});

const Stadium3D = dynamic(() => import("./stadium-3d"), {
  ssr: false,
  loading: () => <p className="grid h-full place-items-center text-neutral-300">Opening the ground…</p>,
});

export type Show = {
  id: number;
  film: string;
  /** The film, for the ones that have footage of their own. */
  media: string;
  /** Pictures for the screen. */
  stills: string[];
  /** A YouTube video. */
  trailer: string | null;
  about: string;
  when: string;
  venueLocal: string | null;
  lang: string;
  model: string | null;
  back: string;
  city: string;
  presold: boolean;
};

/** The same limit as MAX_SEATS in api/booking.py, which is the one that counts. */
const MAX_SEATS = 10;
const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
/** How often to ask which seats have gone. */
const POLL = 3000;

let webgl: boolean | undefined;
const hasWebGL = () => (webgl ??= !!document.createElement("canvas").getContext("webgl2"));
const never = () => () => {};

function inTheWay(v: StadiumView, s: Stadium) {
  const rail = v.rail && `the front railing across ${s.circuit ? "the track" : s.sport === "football" ? "part of the pitch" : v.rail === "pitch" ? "the pitch" : "the near outfield"}`;
  const all = [v.column && "a column partly in the way", rail].filter(Boolean);
  return all.length ? `, with ${all.join(" and ")}` : "";
}

function verdict(v: View): string {
  if (v.lookUp > 32) return "Very close. You'll be looking up for the whole film.";
  if (v.offCentre > 22) return "Off to one side, so the picture will look slanted.";
  if (v.screenAngle > 60) return "Close to the screen. You'll turn your head to follow the action.";
  if (v.screenAngle < 40) return "Further back, with the whole picture in one glance.";
  return "The picture fills your view without any strain.";
}

/** What differs between a cinema and a ground: the seats, and what to say about them. */
export type House = { hall: Hall; stadium?: never } | { hall?: never; stadium: Stadium; start: string };

function useHouse(house: House) {
  return useMemo(() => {
    if (house.hall) {
      const { hall } = house;
      return {
        name: hall.name, seats: buildSeats(hall), word: "hall",
        paper: (s: Seat) => PAPER[s.section],
        score: (s: Seat) => viewFrom(s, hall).score,
        title: (s: Seat) => s.id,
        where: (s: Seat) => s.section,
        verdict: (s: Seat) => verdict(viewFrom(s, hall)),
        more: (s: Seat) => {
          const v = viewFrom(s, hall);
          return `${Math.round(v.distance)} metres from the screen, which fills ${Math.round(v.screenAngle)}° of your view.`;
        },
      };
    }
    const { stadium } = house;
    const start = new Date(house.start);
    return {
      name: stadium.name, seats: buildStadium(stadium) as Seat[], word: stadium.circuit ? "circuit" : "ground",
      paper: (s: Seat) => SEAT_PAPER[(s as StadiumSeat).colour],
      score: (s: Seat) => viewOf(s as StadiumSeat, stadium).score,
      title: (s: Seat) => `${s.row}${s.number}`,
      where: (s: Seat) => `${s.section}, block ${(s as StadiumSeat).block}`,
      verdict: (s: Seat) => {
        const v = viewOf(s as StadiumSeat, stadium);
        if (stadium.circuit) {
          const much = v.track > 900 ? "A long stretch of the track in front of you" : v.track > 600 ? "A good stretch of the track in front of you" : "The cars go by quickly here";
          return `${much}${inTheWay(v, stadium)}. ${shadeFor(s as StadiumSeat, stadium, start)}`;
        }
        const [end, across, between] = stadium.sport === "football" ? ["Behind the goal", "Near the halfway line", "Towards a corner flag"] : ["Behind the bowler's arm", "Square of the wicket", "At an angle to the pitch"];
        const side = v.side < 25 ? end : v.side > 65 ? across : between;
        return `${side}${inTheWay(v, stadium)}. ${shadeFor(s as StadiumSeat, stadium, start)}`;
      },
      more: (s: Seat) => {
        const v = viewOf(s as StadiumSeat, stadium);
        if (stadium.circuit) return `${Math.round(v.distance)} metres from the nearest bit of track, ${Math.round(v.height)} metres up. Up to ${Math.round(v.track / 50) * 50} metres of it within view.`;
        return `${Math.round(v.distance)} metres from the middle of the pitch, ${Math.round(v.height)} metres up.`;
      },
    };
  }, [house]);
}

const problem = async (r: Response) => {
  const body = await r.json().catch(() => null);
  return typeof body?.detail === "string" ? body.detail : "The ticket office isn't answering. Try again in a minute.";
};
const OFFLINE = "You seem to be offline. Check your connection and try again.";

function Countdown({ seconds, onEnd }: { seconds: number; onEnd: () => void }) {
  const [left, setLeft] = useState(Math.ceil(seconds));
  useEffect(() => {
    const end = performance.now() + seconds * 1000;
    const tick = () => {
      const now = Math.max(0, Math.ceil((end - performance.now()) / 1000));
      setLeft(now);
      if (now === 0) {
        clearInterval(timer);
        onEnd();
      }
    };
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [seconds, onEnd]);
  return <span role="timer" className="text-5xl leading-none font-extrabold tabular-nums [font-stretch:75%]">{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</span>;
}

type Props = { house: House; show: Show; status: SeatStatus; /** Seats chosen before signing in. */ asked: string[] };

function Title({ show }: { show: Show }) {
  return (
    <div>
      <Link href={show.back} className="pointer-events-auto -mt-3 flex min-h-11 w-fit items-center text-sm underline underline-offset-4 md:text-base">All shows in {show.city}</Link>
      <h1 className="text-2xl leading-none font-bold [font-stretch:80%] md:text-4xl">{show.film}</h1>
      <p className="mt-1.5 text-sm text-neutral-200 md:text-base">{show.about}</p>
    </div>
  );
}

function Where({ name, show }: { name: string; show: Show }) {
  return (
    <>
      <p className="flex items-baseline justify-between gap-3 leading-tight font-semibold">
        <span>{name}</span>
        {show.venueLocal && <span lang={show.lang} className="shrink-0">{show.venueLocal}</span>}
      </p>
      <p className="text-sm">{show.when}</p>
    </>
  );
}

/** A ground has up to 93,000 seats. Only the browser builds them: a small server takes seconds over it. */
export default function SeatPicker(props: Props) {
  const { house, show } = props;
  const inBrowser = useSyncExternalStore(never, () => true, () => false);
  if (house.hall || inBrowser) return <Picker {...props} />;
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-black text-white md:block">
      <main className="relative min-h-0 flex-1 md:absolute md:inset-0">
        <p className="grid h-full place-items-center text-neutral-300">Opening the {house.stadium.circuit ? "circuit" : "ground"}…</p>
        <header className="absolute inset-x-0 top-0 p-4 md:p-6"><Title show={show} /></header>
      </main>
      <aside className="shrink-0 text-ink md:absolute md:top-6 md:right-6 md:w-80">
        <div className="stub-bottom bg-blank px-5 pt-4 pb-3"><Where name={house.stadium.name} show={show} /></div>
      </aside>
    </div>
  );
}

function Picker({ house, show, status: opening, asked }: Props) {
  const router = useRouter();
  const about = useHouse(house);
  const { seats } = about;
  const byId = useMemo(() => new Map(seats.map((s) => [s.id, s])), [seats]);
  const [status, setStatus] = useState(opening);
  const order = status.order;
  const gone = status.taken.join();
  // Some seats were gone before anyone here came. The API refuses the same ones.
  const early = useMemo(() => (show.presold ? presold(show.id, seats) : []), [show.presold, show.id, seats]);
  const sold = useMemo(() => new Set([...early, ...gone.split(",")]), [early, gone]);
  const can3D = useSyncExternalStore(never, hasWebGL, () => true);
  const start = useMemo(() => (house.stadium ? new Date(house.start) : null), [house]);
  const [wantMap, setWantMap] = useState(false);
  const [seated, setSeated] = useState<Seat | null>(() => byId.get(asked[0]) ?? null);
  const [near, setNear] = useState<Seat | null>(null);
  // In a ground you see the whole stand first, then one block of it.
  const [whole, setWhole] = useState(false);
  const openStand = useCallback((s: Seat, all: boolean) => {
    setSeated(null);
    setNear(s);
    setWhole(all && seats.some((x) => x.section === s.section && (x as StadiumSeat).block > 1));
  }, [seats]);
  const [choice, setChoice] = useState<string[]>(() => opening.order?.seats ?? [...new Set(asked)].filter((id) => byId.has(id)).slice(0, MAX_SEATS));
  const picked = useMemo(() => order?.seats ?? choice.filter((id) => !sold.has(id)), [order, choice, sold]);
  const beaten = order ? [] : choice.filter((id) => sold.has(id));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [paid, setPaid] = useState<Receipt | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const showMap = wantMap || !can3D;

  // Your number in the line, when there is one. Null means you may hold seats.
  const [waiting, setWaiting] = useState<number | null>(null);
  const [turn, setTurn] = useState(false);
  const [recheck, setRecheck] = useState(0);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    let waited = false;
    const ask = async () => {
      let again = 5;
      try {
        const r = await fetch(`/api/shows/${show.id}/line`, { method: "POST" });
        // Sales have closed. Holding a seat says which.
        if (stopped || (r.status >= 400 && r.status < 500)) return;
        if (r.ok) {
          const now: { waiting: number | null; again?: number } = await r.json();
          if (stopped) return;
          setWaiting(now.waiting);
          if (now.waiting === null) {
            setTurn(waited);
            return;
          }
          waited = true;
          setTurn(false);
          again = now.again ?? again;
        }
      } catch {} // Offline: ask again soon, the place is kept.
      if (!stopped) timer = setTimeout(ask, again * 1000);
    };
    ask();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [show.id, recheck]);

  const [playing, setPlaying] = useState(false);
  // Only from a seat: it is what you'd see from there.
  const trailer = seated && !showMap && playing ? show.trailer : null;
  const back = useCallback(() => {
    if (playing) setPlaying(false);
    if (seated) setSeated(null);
    else if (near && !whole && house.stadium) openStand(near, true);
    else setNear(null);
  }, [playing, seated, near, whole, house, openStand]);
  useEffect(() => {
    const leave = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (playing) setPlaying(false);
      else back();
    };
    window.addEventListener("keydown", leave);
    return () => window.removeEventListener("keydown", leave);
  }, [back, playing]);

  const holding = useRef(opening.order?.id);
  const refresh = useCallback(async () => {
    try {
      // Razorpay's webhook does this too, but can't reach a computer at home. Asked again until the money is in.
      if (paid && holding.current)
        await fetch(`/api/orders/${holding.current}/confirm`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(paid) });
      const r = await fetch(`/api/shows/${show.id}/seats`);
      if (!r.ok) return;
      const now: SeatStatus = await r.json();
      const had = holding.current;
      if (had && !now.order) {
        // The hold ended: either it was paid for, or time ran out.
        const o = await fetch(`/api/orders/${had}`);
        if (!o.ok || holding.current !== had) return;
        const { state } = await o.json();
        // The first answer counts: a slower one from an earlier round finds the hold gone and stops.
        const end = (how: Outcome) => {
          if (holding.current === had) setOutcome(how);
          holding.current = undefined;
        };
        if (holding.current !== had) return;
        if (state === "paid") {
          const all = await fetch("/api/orders");
          const booked = all.ok && ((await all.json()) as Bought[]).find((x) => x.id === had);
          // Not this time: the hold is still noted, so the next round asks again.
          if (booked) end(booked);
          return;
        }
        if (state === "refund_due" || state === "refunded") return end("refund");
        if (paid) return end("unsure");
        holding.current = undefined;
        setNotice("Your five minutes ran out, so the seats are free again.");
      }
      holding.current = now.order?.id;
      setStatus(now);
    } catch {} // Offline: the next round will catch up.
  }, [show.id, paid]);
  useEffect(() => {
    if (outcome) return;
    const timer = setInterval(() => document.hidden || refresh(), paid ? 1500 : waiting ? POLL * 20 : POLL);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [refresh, paid, waiting, outcome]);

  /** Runs one request at a time and says what went wrong. */
  const act = async (go: () => Promise<void>) => {
    setBusy(true);
    setNotice("");
    try {
      await go();
    } catch {
      setNotice(OFFLINE);
    }
    setBusy(false);
  };
  const hold = () => act(async () => {
    const r = await fetch(`/api/shows/${show.id}/hold`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ seats: picked }) });
    if (r.status === 401) return router.push(`/?next=${encodeURIComponent(`/show/${show.id}?seats=${picked.join()}`)}`);
    if (r.status === 429) setRecheck((n) => n + 1);
    else if (!r.ok) setNotice(await problem(r));
    else setChoice(picked);
    await refresh();
  });
  const [sent, setSent] = useState("");
  /** The phone's own share sheet, or a copied link where there isn't one. */
  const share = async () => {
    const url = `${location.origin}/show/${show.id}?seats=${picked.join()}`;
    try {
      if (navigator.share) await navigator.share({ title: show.film, text: `${picked.join(", ")} for ${show.film}`, url });
      else {
        await navigator.clipboard.writeText(url);
        setSent(picked.join());
      }
    } catch {} // They closed it, or the browser said no.
  };
  const letGo = () => act(async () => {
    const r = await fetch(`/api/orders/${order!.id}`, { method: "DELETE" });
    if (r.ok) holding.current = undefined;
    else setNotice(await problem(r));
    await refresh();
  });
  const payNow = () => act(async () => {
    const r = await fetch(`/api/orders/${order!.id}/pay`, { method: "POST" });
    if (!r.ok) return setNotice(await problem(r));
    await openCheckout(await r.json(), `${picked.join(", ")} for ${show.film}`, setPaid);
  });

  // On wide screens the ticket lies over the hall; the camera needs to know how much it hides.
  const ticket = useRef<HTMLElement>(null);
  const [covered, setCovered] = useState(0);
  useEffect(() => {
    const measure = () => {
      // Gone once you've paid.
      const r = ticket.current?.getBoundingClientRect();
      if (r) setCovered(window.innerWidth >= 768 ? window.innerWidth - r.left : 0);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const mine = picked.map((id) => byId.get(id)!);
  const total = mine.reduce((sum, s) => sum + s.price, 0);
  const { hall, stadium } = house;
  // Free seats are whatever colours this ground's seats are.
  const free = useMemo(() => {
    if (!stadium) return undefined;
    const inks = [...new Set(stadium.stands.flatMap((t) => t.panels ?? t.banks.flatMap((b) => b.seats.map(([c]) => c))))].slice(0, 3).map((c) => SEAT_COLOURS[c]);
    return { background: `linear-gradient(90deg, ${inks.map((c, i) => `${c} ${(i * 100) / inks.length}% ${((i + 1) * 100) / inks.length}%`).join(", ")})` };
  }, [stadium]);
  const isMine = !!seated && picked.includes(seated.id);
  const isTaken = !!seated && sold.has(seated.id);
  const full = picked.length === MAX_SEATS;
  const toggle = (id: string) =>
    setChoice(picked.includes(id) ? picked.filter((x) => x !== id) : picked.length < MAX_SEATS ? [...picked, id] : picked);

  // What was asked for, where we've already sent them, and the seats they're looking at now.
  const [finder, setFinder] = useState<{ count: number; most: number; shown: string[]; now: string } | null>(null);
  const prices = useMemo(() => [...new Set(seats.map((s) => s.price))].sort((a, b) => a - b), [seats]);
  const find = (count: number, most: number, shown: string[] = []) => {
    const look = (skip: string[]) => together({ seats, gone: sold, count, most, score: about.score, skip: new Set(skip) });
    // After the last place, start again from the best.
    const again = look(shown);
    const found = again ?? look([]);
    if (!found) return setNotice(`There aren't ${count} free seats together${most < Infinity ? ` for up to ${rupees.format(most)} each` : ""}. Try ${most < Infinity ? "a higher price or " : ""}fewer seats.`);
    const ids = found.map((s) => s.id);
    setNotice("");
    setFinder({ count, most, shown: [...(again ? shown : []), place(found[0])], now: ids.join() });
    setChoice(ids);
    setNear(null);
    setSeated(found[Math.floor((count - 1) / 2)]);
  };
  const finding = !!finder && !order && finder.now === picked.join();

  const sight = !stadium ? "screen" : stadium.circuit ? "track" : "field";
  const paper = `transition-colors duration-500 ${seated ? about.paper(seated) : "bg-blank"}`;
  const demo = stadium ? (
    <p className="mt-2 text-xs">
      A demo with test payments: the {stadium.circuit ? "race" : "fixture"}, times and prices are made up, and tickets won&apos;t get you in. Stands and roofs follow the real {about.word}. Rows, seat numbers and shade times are approximate. Map data ©{" "}
      <a href="https://www.openstreetmap.org/copyright" className="underline">OpenStreetMap</a> contributors.
    </p>
  ) : <p className="mt-2 text-xs">A demo with test payments: showtimes and prices are made up, and tickets won&apos;t get you in. The hall&apos;s shape, size and seats are our estimate, not this cinema&apos;s own plan.</p>;

  const tab = (on: boolean) => `min-h-11 border-b-2 text-base ${on ? "border-ivory text-white" : "border-transparent text-neutral-300 hover:text-white"}`;

  // Paid: the hall has done its job, so the ticket machine takes its place.
  if (paid || outcome) {
    return <TicketMachine title={show.film} when={show.when} amount={total} seats={picked} outcome={outcome} place={{ venue: about.name, venue_local: show.venueLocal, lang: show.lang, model: show.model }} />;
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-black text-white md:block">
      <main className="relative min-h-0 flex-1 md:absolute md:inset-0">
        {showMap ? (
          <div className="absolute inset-0" style={{ right: covered }}>
            {stadium ? (
              <>
                <StadiumMap stadium={stadium} seats={seats as StadiumSeat[]} sold={sold} picked={picked} seated={seated as StadiumSeat | null} near={near as StadiumSeat | null} onSeat={setSeated} onNear={(s) => (s ? openStand(s, false) : setNear(null))} />
                {(near || seated) && <button type="button" onClick={() => { setSeated(null); setNear(null); }} className={`${BACK} z-20 bg-ivory! text-ink!`}>Back to the plan</button>}
              </>
            ) : <SeatMap hall={hall!} seats={seats} sold={sold} picked={picked} seated={seated} onSeat={setSeated} />}
          </div>
        ) : (
          <div
            data-hall
            tabIndex={0}
            role="application"
            aria-label={`3D ${about.word}. Arrow keys look around, plus and minus zoom, Escape goes back. The seat map lists every seat.`}
            className="absolute inset-0 outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ivory"
          >
            {stadium
              ? <Stadium3D stadium={stadium} start={start!} seats={seats as StadiumSeat[]} sold={sold} picked={picked} seated={seated as StadiumSeat | null} near={near as StadiumSeat | null} whole={whole} covered={covered} onSeat={setSeated} onNear={(s) => openStand(s, !near)} />
              : <Hall3D hall={hall!} media={show.media} stills={show.stills} seats={seats} sold={sold} picked={picked} seated={seated} near={near} covered={covered} onSeat={setSeated} onNear={setNear} />}
            {!seated && <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-linear-to-t from-black to-transparent md:hidden" />}
            {seated || near ? (
              <button type="button" onClick={back} className={BACK}>
                {seated && near ? "Back to the rows" : near && !whole && stadium ? "Back to the stand" : `Back to the ${about.word}`}
              </button>
            ) : null}
            {seated && show.trailer && !playing && (
              <button type="button" onClick={() => setPlaying(true)} style={{ marginRight: covered }} className="absolute right-3 bottom-3 min-h-11 bg-ivory px-4 text-base font-semibold text-ink hover:bg-white md:right-6 md:bottom-6">Play trailer</button>
            )}
          </div>
        )}

        <header className={`pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-4 p-4 md:p-6 ${showMap ? "bg-black" : "bg-linear-to-b from-black/80 to-transparent pb-10"}`} style={{ right: covered }}>
          <Title show={show} />
          {can3D && (
            <div role="group" aria-label={`How to show the ${about.word}`} className="pointer-events-auto -mt-2 flex shrink-0 gap-4">
              <button type="button" aria-pressed={!showMap} className={tab(!showMap)} onClick={() => setWantMap(false)}>{stadium?.circuit ? "Circuit" : stadium ? "Ground" : "Hall"}</button>
              <button type="button" aria-pressed={showMap} className={tab(showMap)} onClick={() => setWantMap(true)}>Seat map</button>
            </div>
          )}
        </header>
        {trailer && hall && <Trailer video={trailer} film={show.film} covered={covered} angle={viewFrom(seated!, hall).screenAngle} onClose={() => setPlaying(false)} />}
      </main>

      <aside
        ref={ticket}
        className="relative max-h-[52dvh] shrink-0 overflow-y-auto text-ink md:absolute md:top-6 md:right-6 md:max-h-[calc(100dvh-48px)] md:w-80"
      >
        <div className={`stub-bottom px-5 pt-4 pb-3 ${paper}`}>
          <Where name={about.name} show={show} />
        </div>

        {(waiting || (turn && !order)) && (
          <div role="status" className={`stub-both px-5 py-3 ${paper}`}>
            {waiting ? (
              <>
                <p className="flex items-end justify-between gap-3">
                  <span className="text-5xl leading-[0.85] font-extrabold tabular-nums [font-stretch:75%]">{waiting.toLocaleString("en-IN")}</span>
                  <span className="text-right text-sm leading-tight">Your number in line.<br />People go in as they came.</span>
                </p>
                <p className="mt-2 leading-snug">Look around and choose while you wait. Keep this page open: you can hold seats when it&apos;s your turn.</p>
              </>
            ) : <p className="text-lg leading-snug font-bold">It&apos;s your turn. You have 10 minutes to hold your seats.</p>}
          </div>
        )}

        {/* On a phone the clock and the Pay button matter more than the seat you already chose. */}
        <div aria-live="polite" className={`px-5 pt-4 pb-4 ${mine.length ? "stub-both" : "stub-top"} ${order && (!seated || isMine) ? "max-md:hidden" : ""} ${paper}`}>
          {finding && (
            <p className="-mt-3 mb-4 flex items-center justify-between gap-3 border-b border-ink/20">
              <span className="font-semibold">{finder.shown.length === 1 ? "The best we found" : "Another spot"}</span>
              <button type="button" onClick={() => find(finder.count, finder.most, finder.shown)} className="min-h-11 shrink-0 font-semibold underline underline-offset-4">Somewhere else</button>
            </p>
          )}
          {seated ? (
            <>
              <div className="flex items-end justify-between gap-3">
                <h2 className="text-7xl leading-[0.8] font-extrabold tracking-tight [font-stretch:75%] md:text-8xl">{about.title(seated)}</h2>
                <p className="text-right leading-tight text-balance">
                  <span className="block text-2xl font-bold">{rupees.format(seated.price)}</span>
                  {about.where(seated)}
                </p>
              </div>
              <p className="mt-4 leading-snug">
                <strong>View {about.score(seated)} out of 100.</strong> {about.verdict(seated)}
              </p>
              <p className="mt-1 hidden text-sm md:block">
                {about.more(seated)}
              </p>
              <button
                type="button"
                disabled={isTaken || !!order || (full && !isMine)}
                onClick={() => toggle(seated.id)}
                className={`mt-3 min-h-12 w-full px-4 text-lg font-semibold disabled:bg-transparent disabled:text-ink disabled:outline-1 disabled:outline-ink/50 ${isMine ? "outline-2 -outline-offset-2 outline-ink hover:bg-ink/10" : "bg-ink text-white hover:bg-black"}`}
              >
                {isTaken ? "Already taken" : order ? (isMine ? "Held for you" : "Change seats to take this one") : isMine ? `Give up ${about.title(seated)}` : full ? `${MAX_SEATS} seats is the limit` : `Take ${about.title(seated)}`}
              </button>
            </>
          ) : (
            <>
              <h2 className="text-3xl leading-none font-bold [font-stretch:80%]">{!near ? "Sit before you book" : whole ? near.section : "Now pick a seat"}</h2>
              <p className="mt-2 leading-snug">
                {near && whole
                  ? `${rupees.format(near.price)} a seat. Tap a block to see its rows. Drag to look along the stand.`
                  : near
                  ? `${stadium ? `${about.where(near)}, ${rupees.format(near.price)}. ` : ""}${stadium ? "Drag to look around." : "Drag to move along the rows."} Tap a seat to see the ${sight} from it.`
                  : `Tap any ${stadium ? "stand, then a seat," : "seat"} to see the ${sight} from it. Take up to ${MAX_SEATS}.`}
              </p>
              {!near && mine.length === 0 && (
                <form
                  className="mt-3 border-y border-ink/20 py-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const asked = new FormData(e.currentTarget);
                    find(Number(asked.get("count")), Number(asked.get("most")) || Infinity);
                  }}
                >
                  <div className="flex gap-3">
                    <label className="flex-1 text-sm">
                      Seats together
                      <select name="count" defaultValue={finder?.count ?? 2} className={SELECT}>
                        {Array.from({ length: MAX_SEATS }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
                      </select>
                    </label>
                    <label className="flex-1 text-sm">
                      Price for each
                      <select name="most" defaultValue={finder && finder.most < Infinity ? finder.most : ""} className={SELECT}>
                        <option value="">Any</option>
                        {prices.slice(0, -1).map((p) => <option key={p} value={p}>Up to {rupees.format(p)}</option>)}
                      </select>
                    </label>
                  </div>
                  <button type="submit" className={PRIMARY}>Find the best seats</button>
                  <Notice beaten={beaten} text={notice} />
                </form>
              )}
              <ul className="mt-3 flex gap-5 text-sm">
                {[["Free", stadium ? "" : "bg-velvet"], [stadium ? "Taken" : "Taken, folded up", "bg-neutral-700"], ["Yours", "bg-ivory outline-1 outline-ink/40"]].map(([k, c]) => (
                  <li key={k} className="flex items-center gap-1.5">
                    <span aria-hidden style={k === "Free" ? free : undefined} className={`h-3.5 w-3 rounded-t-[4px] rounded-b-[1px] ${c}`} />
                    {k}
                  </li>
                ))}
              </ul>
              {stadium && !near && (
                <ul aria-label="Stands" className="mt-3 max-h-64 overflow-y-auto border-y border-ink/20 max-md:max-h-none">
                  {stadium.stands.map((t) => (
                    <li key={t.code}>
                      <button
                        type="button"
                        onClick={() => {
                          const inside = seats.filter((s) => s.section === t.name);
                          openStand(inside[Math.floor(inside.length / 2)], true);
                        }}
                        className="flex min-h-11 w-full items-center justify-between gap-3 border-b border-ink/10 text-left hover:underline"
                      >
                        <span className="font-semibold">{t.name}</span>
                        <span className="tabular-nums">{rupees.format(t.price)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          {mine.length === 0 && (
            <>
              {(seated || near) && <Notice beaten={beaten} text={notice} />}
              {demo}
            </>
          )}
        </div>

        {mine.length > 0 && (
          <section aria-label="Your seats" className={`stub-top px-5 pt-2 pb-4 ${paper}`}>
            <ul>
              {mine.map((s) => (
                <li key={s.id} className="flex items-center border-b border-ink/20">
                  <button type="button" onClick={() => setSeated(s)} className="flex min-h-11 flex-1 items-center gap-3 text-left hover:underline">
                    <span className={`text-lg font-bold ${stadium ? "w-24" : "w-10"}`}>{s.id}</span>
                    <span className="flex-1 text-sm">View {about.score(s)}</span>
                    <span className="tabular-nums">{rupees.format(s.price)}</span>
                  </button>
                  {!order && <button type="button" aria-label={`Give up ${s.id}`} onClick={() => toggle(s.id)} className="-mr-3 size-11 text-xl hover:bg-ink/10">×</button>}
                </li>
              ))}
            </ul>
            {/* Stays in sight however many seats are listed above it. */}
            <div className={`sticky bottom-0 pb-3 ${paper}`}>
            <p className="flex justify-between pt-2 text-lg font-bold">
              <span>Total</span>
              <span className="tabular-nums">{rupees.format(total)}</span>
            </p>
            <Notice beaten={beaten} text={notice} />
            {!order ? (
              <button type="button" disabled={busy || !!waiting} onClick={hold} className={PRIMARY}>{busy ? "One moment…" : waiting ? "Hold when it's your turn" : "Hold for 5 minutes"}</button>
            ) : (
              <>
                <div className="mt-3 flex items-end justify-between gap-3">
                  <Countdown seconds={order.expires_in} onEnd={refresh} />
                  <p className="text-right text-sm leading-tight">Held for you.<br />Pay before it runs out.</p>
                </div>
                <button type="button" disabled={busy} onClick={payNow} className={PRIMARY}>{busy ? "One moment…" : `Pay ${rupees.format(total)}`}</button>
                <button type="button" disabled={busy} onClick={letGo} className="mt-1 min-h-11 font-semibold underline underline-offset-4">Change seats</button>
              </>
            )}
            </div>
            {!order && <button type="button" onClick={share} className="mb-2 min-h-11 font-semibold underline underline-offset-4"><span aria-live="polite">{sent === picked.join() ? "Link copied" : `Share ${mine.length === 1 ? "this seat" : "these seats"}`}</span></button>}
            {demo}
          </section>
        )}
      </aside>
    </div>
  );
}

/** YouTube's own player, as wide as the screen looks from this seat. Its rules: nothing in front of it, and at least 200 pixels tall. */
function Trailer({ video, film, covered, angle, onClose }: { video: string; film: string; covered: number; angle: number; onClose: () => void }) {
  // The hall shows 74° across from a seat; see Rig in hall-3d.tsx.
  const share = Math.min(1, Math.tan((angle * Math.PI) / 360) / Math.tan((74 * Math.PI) / 360));
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/90" style={{ right: covered }}>
      <iframe
        src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(video)}?autoplay=1&mute=1&playsinline=1&rel=0`}
        title={`Trailer for ${film}`}
        allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        className="aspect-video min-w-[356px]"
        style={{ width: `min(${Math.round(share * 100)}%, calc((100dvh - 9rem) * 16 / 9))` }}
      />
      <button type="button" autoFocus onClick={onClose} className="min-h-11 bg-ivory px-4 font-semibold text-ink hover:bg-white">Close trailer</button>
    </div>
  );
}

const BACK = "absolute bottom-3 left-3 min-h-11 bg-black/75 px-4 text-base text-white hover:bg-black md:bottom-6 md:left-6";
const SELECT = "mt-1 block min-h-11 w-full border-b-2 border-ink bg-white/40 px-2 text-base font-semibold";
const PRIMARY = "mt-3 min-h-12 w-full bg-ink px-4 text-lg font-semibold text-white hover:bg-black disabled:opacity-70";

function Notice({ beaten, text }: { beaten: string[]; text: string }) {
  const words = text || (beaten.length ? `${beaten.join(" and ")} ${beaten.length === 1 ? "was" : "were"} just taken by someone else.` : "");
  return <p role="alert" className="mt-3 leading-snug font-semibold text-[#8a0f1b] empty:hidden">{words}</p>;
}
