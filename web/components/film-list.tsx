"use client";

import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { Listed, Listings } from "@/lib/api";
import { cinemas, narrow, split } from "@/lib/films";
import { patient } from "@/lib/patient";
import { clock, length, rupees } from "@/lib/when";
import Tapped from "./tapped";

const LANG: Record<string, string> = { Kannada: "kn", Tamil: "ta", Hindi: "hi", Telugu: "te" };
/** Cinemas shown under a film, and films in the short list, before asking for the rest. */
const SOME = 3, FEW = 12;
/** Full-size films on a phone, where each takes most of the screen. */
const BIG = 6;

const MORE = "mt-6 min-h-12 bg-blank px-5 text-lg font-bold text-ink outline-offset-2 hover:bg-gold focus-visible:outline-2 focus-visible:outline-white";

const facts = (f: Listed) => [f.language, f.genre?.toLowerCase(), f.certificate, f.minutes && length(f.minutes)].filter(Boolean).join(", ");

/** Whole lists this tab has already fetched, so coming back from a show opens at the same height. */
const kept = new Map<string, Listed[]>();

export default function FilmList({ films: first, total, city, day, language }: { films: Listed[]; total: number; city: string; day: string; language?: string }) {
  const key = `${city} ${day} ${language ?? ""}`;
  const [got, setGot] = useState<{ key: string; films: Listed[] | null }>({ key: "", films: null });
  const [tries, setTries] = useState(0);
  const partial = first.length < total;
  const whole = !partial ? first : ((got.key === key ? got.films : null) ?? kept.get(key));
  const failed = !whole && got.key === key;
  const films = whole ?? first;
  useEffect(() => {
    if (!partial) return;
    let gone = false;
    patient(() => fetch(`/api/cities/${city}?${new URLSearchParams({ kind: "movie", day })}`))
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(({ events }: Listings) => {
        const all = language ? events.filter((f) => f.language === language) : events;
        kept.set(key, all);
        if (!gone) setGot({ key, films: all });
      })
      .catch(() => gone || setGot({ key, films: null }));
    return () => void (gone = true);
  }, [partial, key, city, day, language, tries]);

  const asked = useSearchParams();
  const [typed, setTyped] = useState(asked?.get("film") ?? "");
  const [cinema, setCinema] = useState(asked?.get("cinema") ?? "");
  const [allBig, setAllBig] = useState(false);
  const [all, setAll] = useState(false);
  const { main, rest } = split(films);
  const lead = narrow(main, typed, cinema);
  const more = narrow(rest, typed, cinema);
  const looking = !!(typed.trim() || cinema);
  const shown = all || looking ? more : more.slice(0, FEW);
  const places = cinemas(films);

  const look = (film: string, at: string) => {
    setTyped(film);
    setCinema(at);
    // In the address too, so coming back from a show finds the same list.
    const url = new URL(location.href);
    for (const [k, v] of [["film", film.trim()], ["cinema", at]]) if (v) url.searchParams.set(k, v); else url.searchParams.delete(k);
    history.replaceState(null, "", url);
  };

  return (
    <>
      <div role="search" className="mt-6 grid gap-3 sm:grid-cols-2 md:max-w-3xl md:gap-6">
        <input type="search" aria-label="Find a film" placeholder="Find a film" value={typed} onChange={(e) => look(e.target.value, cinema)} className="h-12 w-full border-b-2 border-neutral-600 bg-neutral-900 px-3 text-lg outline-none placeholder:text-neutral-400 focus:border-ivory" />
        <select aria-label="Cinema" value={cinema} onChange={(e) => look(typed, e.target.value)} className="h-12 w-full border-b-2 border-neutral-600 bg-neutral-900 px-2 text-lg outline-none focus:border-ivory">
          <option value="">Every cinema</option>
          {/* Still chosen on a day when it has nothing on. */}
          {(cinema && !places.includes(cinema) ? [cinema, ...places] : places).map((p) => <option key={p}>{p}</option>)}
        </select>
      </div>
      <p role="status" className="sr-only">{looking && whole ? `${lead.length + more.length} films found` : ""}</p>

      {lead.length + more.length === 0 && whole && (
        <p className="mt-10 text-lg">
          No film here{typed.trim() && <> called “{typed.trim()}”</>}{cinema && <> at {cinema}</>} on this day.{" "}
          <button type="button" className="min-h-11 underline underline-offset-4" onClick={() => look("", "")}>See them all</button>
        </p>
      )}
      <ul>{lead.map((f, i) => <li key={f.slug} className={i >= BIG && !allBig && !looking ? "max-md:hidden" : ""}><Film film={f} first={i === 0} /></li>)}</ul>
      {lead.length > BIG && !allBig && !looking && <button type="button" onClick={() => setAllBig(true)} className={`${MORE} md:hidden`}>Show {lead.length - BIG} more films</button>}
      {more.length > 0 && (
        <section aria-labelledby="also" className={lead.length ? "mt-12" : "mt-8"}>
          <h2 id="also" className="text-3xl font-bold [font-stretch:80%] md:text-5xl">Also showing</h2>
          <ul className="mt-4 md:columns-2 md:gap-x-10">{shown.map((f) => <li key={f.slug} className="break-inside-avoid"><Short film={f} /></li>)}</ul>
          {shown.length < more.length && (
            <button type="button" onClick={() => setAll(true)} className={MORE}>Show {more.length - shown.length} more films</button>
          )}
        </section>
      )}
      {failed ? (
        <p role="status" className="mt-8 text-lg">
          The other {total - first.length} films didn&apos;t load.{" "}
          <button type="button" className="min-h-11 underline underline-offset-4" onClick={() => { setGot({ key: "", films: null }); setTries(tries + 1); }}>Try again</button>
        </p>
      ) : !whole && <p role="status" className="mt-8 text-lg text-neutral-300">Getting the other {total - first.length} films…</p>}
    </>
  );
}

/** A film with one cinema, on one line of the list. */
function Short({ film }: { film: Listed }) {
  return (
    <article className="grid grid-cols-[3.5rem_1fr] gap-x-4 border-b border-neutral-800 py-4">
      <div className="relative h-21 overflow-hidden bg-neutral-900">
        <Image src={film.poster ?? `/films/${film.slug}-poster.webp`} alt="" fill sizes="56px" className="object-cover" />
      </div>
      <div className="min-w-0">
        <h3 className="text-xl leading-tight font-bold [font-stretch:85%]">{film.title}</h3>
        <p className="text-sm text-neutral-300">{facts(film)}</p>
        {film.venues.map((v) => (
          <div key={v.name} className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
            <Times shows={v.shows} />
            <p className="text-sm leading-tight">{v.name}, <span className="text-neutral-300">{v.area}</span></p>
          </div>
        ))}
      </div>
    </article>
  );
}

function Places({ venues }: { venues: Listed["venues"] }) {
  return (
    <ul className="space-y-5">
      {venues.map((v) => (
        <li key={v.name} className="grid gap-2 md:grid-cols-[13rem_1fr] md:items-center">
          <p className="leading-tight"><strong className="font-semibold">{v.name}</strong><span className="text-neutral-300 max-md:ml-2 md:block">{v.area}</span></p>
          <Times shows={v.shows} />
        </li>
      ))}
    </ul>
  );
}

function Times({ shows }: { shows: Listed["venues"][number]["shows"] }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {shows.map((s) => (
        <li key={s.id}>
          {/* Not fetched ahead: a page of these would be a hundred requests, and the free server is tiny. */}
          <Link prefetch={false} href={`/show/${s.id}`} className="relative block min-w-24 bg-blank px-3 py-1.5 text-center text-ink outline-offset-2 hover:bg-gold focus-visible:outline-2 focus-visible:outline-white">
            <span className="block text-lg leading-tight font-bold">{clock(s.starts_at)}</span>
            <span className="block text-sm leading-tight">from {rupees(s.price_from)}</span>
            <Tapped />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Film({ film, first }: { film: Listed; first: boolean }) {
  return (
    <article className="grid grid-cols-[7rem_1fr] gap-x-4 gap-y-5 border-b border-neutral-800 py-8 md:grid-cols-[15rem_1fr] md:grid-rows-[auto_1fr] md:gap-x-10 md:gap-y-7 md:py-12">
      <div className="relative aspect-2/3 overflow-hidden md:row-span-2">
        <Image src={film.poster ?? `/films/${film.slug}-poster.webp`} alt={`Poster for ${film.title}`} fill priority={first} sizes="(min-width: 768px) 240px, 112px" className="object-cover" />
        {/* Real posters already carry their title. */}
        {!film.poster && <p lang={film.language ? LANG[film.language] : undefined} aria-hidden className="absolute inset-x-0 top-0 bg-linear-to-b from-black/60 to-transparent px-2 pt-2 pb-6 text-center text-xl leading-tight font-bold md:px-4 md:pt-5 md:text-4xl">
          {film.local_title}
        </p>}
      </div>
      <div>
        <h2 className="text-3xl leading-none font-bold [font-stretch:80%] md:text-5xl">{film.title}</h2>
        <p className="mt-2 text-neutral-300">{facts(film)}</p>
        <p className="mt-2 line-clamp-4 max-w-prose leading-snug">{film.about}</p>
      </div>
      <div className="col-span-2 space-y-5 md:col-span-1">
        <Places venues={film.venues.slice(0, SOME)} />
        {film.venues.length > SOME && (
          <details className="group space-y-5">
            <summary className="flex min-h-11 w-fit cursor-pointer items-center underline underline-offset-4 group-open:hidden">{film.venues.length - SOME} more {film.venues.length - SOME === 1 ? "cinema" : "cinemas"}</summary>
            <Places venues={film.venues.slice(SOME)} />
          </details>
        )}
      </div>
    </article>
  );
}
