import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import Ground from "@/components/ground";
import TopBar from "@/components/top-bar";
import { getListings, getUser, type Kind, type Listed } from "@/lib/api";
import { clock, length, longDay, rupees, shortDay } from "@/lib/when";

const KINDS: Record<Kind, string> = { movie: "Films", cricket: "Cricket", football: "Football", racing: "Formula 1" };
const LANG: Record<string, string> = { Kannada: "kn", Tamil: "ta", Hindi: "hi", Telugu: "te" };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export async function generateMetadata({ params }: PageProps<"/in/[city]">): Promise<Metadata> {
  const { city } = await getListings((await params).city, "movie");
  return { title: `What's on in ${city.name}` };
}

export default async function InCity({ params, searchParams }: PageProps<"/in/[city]">) {
  const [{ city: slug }, q] = await Promise.all([params, searchParams]);
  const asked = one(q.kind);
  const kind: Kind = asked === "cricket" || asked === "football" || asked === "racing" ? asked : "movie";
  const day = /^\d{4}-\d{2}-\d{2}$/.test(one(q.day) ?? "") ? one(q.day) : undefined;
  const [{ city, kinds, days, day: open, events: all }, user] = await Promise.all([getListings(slug, kind, day), getUser()]);
  // In the order the films come, so the city's own language leads.
  const languages = kind === "movie" ? Map.groupBy(all.filter((e) => e.language), (e) => e.language!) : new Map<string, Listed[]>();
  const language = one(q.language);
  const events = language ? (languages.get(language) ?? []) : all;
  const link = (d?: string, l?: string) => `/in/${city.slug}?${new URLSearchParams({ kind: "movie", ...(d && { day: d }), ...(l && { language: l }) })}`;

  return (
    <>
      <TopBar user={user} city={city} kind={kind} here={kind === "movie" ? link(day, language) : `/in/${city.slug}?kind=${kind}`} />
      <main className="mx-auto max-w-6xl px-4 pt-4 pb-20 md:px-8 md:pt-8">
        <h1 className="sr-only">{KINDS[kind]} in {city.name}</h1>
        <nav aria-label="What to watch" className="flex gap-4 md:gap-8">
          {kinds.map((k) => (
            <Link
              key={k}
              href={`/in/${city.slug}?kind=${k}`}
              aria-current={k === kind ? "page" : undefined}
              className={`min-h-11 whitespace-nowrap font-bold ${kinds.length > 3 ? "text-[1.75rem]" : "text-4xl"} [font-stretch:80%] md:text-6xl ${k === kind ? "text-white" : "text-neutral-500 hover:text-neutral-200"}`}
            >
              {KINDS[k]}
            </Link>
          ))}
        </nav>

        {kind === "movie" && (
          <nav aria-label="Day" className="-mx-4 mt-6 flex overflow-x-auto border-b border-neutral-700 px-4 [scrollbar-width:none] md:mx-0 md:px-0">
            {days.map((d) => (
              <Link
                key={d}
                href={link(d, language)}
                scroll={false}
                aria-current={d === open ? "date" : undefined}
                className={`-mb-px flex min-h-12 shrink-0 items-center border-b-2 px-3 first:pl-0 ${d === open ? "border-ivory text-white" : "border-transparent text-neutral-300 hover:text-white"}`}
              >
                {shortDay(`${d}T12:00:00+05:30`)}
              </Link>
            ))}
          </nav>
        )}

        {languages.size > 1 && (
          <nav aria-label="Language" className="-mx-4 flex gap-x-5 overflow-x-auto px-4 pt-3 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
            {[["", all.length] as const, ...[...languages].map(([l, films]) => [l, films.length] as const)].map(([l, n]) => (
              <Link
                key={l}
                href={link(open ?? undefined, l)}
                scroll={false}
                aria-current={l === (language ?? "") ? "true" : undefined}
                className={`flex min-h-11 shrink-0 items-center gap-1.5 border-b-2 ${l === (language ?? "") ? "border-ivory text-white" : "border-transparent text-neutral-300 hover:text-white"}`}
              >
                {l || "All"} <span className="text-sm text-neutral-400 tabular-nums">{n}</span>
              </Link>
            ))}
          </nav>
        )}

        {language && events.length === 0 ? (
          <p className="mt-10 text-lg">No {language} films on this day. <Link className="underline underline-offset-4" href={link(open ?? undefined)}>See them all</Link>.</p>
        ) : events.length === 0 && <p className="mt-10 text-lg">Nothing is listed here yet. Try another day or <Link className="underline underline-offset-4" href="/cities">another city</Link>.</p>}
        <ul>{events.map((e, i) => <li key={e.slug}>{e.kind === "movie" ? <Film film={e} first={i === 0} /> : <Match match={e} />}</li>)}</ul>
        {kind !== "movie" && events.length > 0 && (
          <p className="mt-10 max-w-prose text-sm text-neutral-300">
            A demo. The {kind === "racing" ? "circuit is" : "teams and grounds are"} real, but the {kind === "racing" ? "race" : "fixtures"}, times and prices are made up, and tickets here won&apos;t get you in.
            Standpoint has no link with any {kind === "racing" ? "race organiser or team" : "club, league or stadium"}.
          </p>
        )}
        {events.some((e) => e.poster) && (
          <div className="mt-10 flex max-w-prose items-start gap-5 text-sm text-neutral-300">
          {/* eslint-disable-next-line @next/next/no-img-element -- a small SVG gains nothing from resizing */}
          <img src="/tmdb.svg" alt="TMDB" width={56} height={40} className="mt-1 shrink-0" />
          <p>
            The films are really in theatres. The cinemas are real too, but the showtimes and prices are made up, and tickets here won&apos;t get you in anywhere.
            Film details and pictures come from <a href="https://www.themoviedb.org" className="underline underline-offset-4">TMDB</a>. This product uses the TMDB API but is not endorsed or certified by TMDB.
          </p>
          </div>
        )}
      </main>
    </>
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
        <p className="mt-2 text-neutral-300">
          {[film.language, film.genre?.toLowerCase(), film.certificate, film.minutes && length(film.minutes)].filter(Boolean).join(", ")}
        </p>
        <p className="mt-2 line-clamp-4 max-w-prose leading-snug">{film.about}</p>
      </div>
      <ul className="col-span-2 space-y-5 md:col-span-1">
        {film.venues.map((v) => (
          <li key={v.name} className="grid gap-2 md:grid-cols-[13rem_1fr] md:items-center">
            <p className="leading-tight"><strong className="font-semibold">{v.name}</strong><span className="text-neutral-300 max-md:ml-2 md:block">{v.area}</span></p>
            <ul className="flex flex-wrap gap-2">
              {v.shows.map((s) => (
                <li key={s.id}>
                  <Link href={`/show/${s.id}`} className="block min-w-24 bg-blank px-3 py-1.5 text-center text-ink outline-offset-2 hover:bg-gold focus-visible:outline-2 focus-visible:outline-white">
                    <span className="block text-lg leading-tight font-bold">{clock(s.starts_at)}</span>
                    <span className="block text-sm leading-tight">from {rupees(s.price_from)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </article>
  );
}

function Match({ match }: { match: Listed }) {
  const [home, away] = match.title.split(/ v |: /);
  const { name, area, shows } = match.venues[0];
  const s = shows[0];
  return (
    <article className="grid grid-cols-[5.5rem_1fr] items-start gap-x-5 border-b border-neutral-800 py-8 md:grid-cols-[11rem_1fr_16rem] md:gap-x-10 md:py-10">
      <Ground kind={match.kind as Exclude<Kind, "movie">} />
      <div>
        <h2 className="text-3xl leading-[1.02] font-bold [font-stretch:80%] md:text-5xl">
          {home}{match.kind !== "racing" && <span className="sr-only"> versus </span>}<br />{away}
        </h2>
        <p className="mt-3 text-neutral-300">{match.about}</p>
      </div>
      <div className="col-span-2 mt-5 leading-snug md:col-span-1 md:mt-0">
        <p className="text-lg font-semibold">{longDay(s.starts_at)}, {clock(s.starts_at)}</p>
        <p className="text-neutral-300">{name}, {area}</p>
        <p className="mt-3">From {rupees(s.price_from)}</p>
        {s.on_sale_at ? <p>Seats go on sale {shortDay(s.on_sale_at)}, {clock(s.on_sale_at)}</p> : (
          <Link href={`/show/${s.id}`} className="mt-3 inline-flex min-h-11 items-center bg-blank px-4 text-lg font-bold text-ink outline-offset-2 hover:bg-gold focus-visible:outline-2 focus-visible:outline-white">Choose seats</Link>
        )}
      </div>
    </article>
  );
}
