import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ComponentProps } from "react";
import FilmList from "@/components/film-list";
import Ground from "@/components/ground";
import Tapped from "@/components/tapped";
import Foot from "@/components/foot";
import TopBar from "@/components/top-bar";
import { getListings, getUser, type Kind, type Listed } from "@/lib/api";
import { opening } from "@/lib/films";
import { KINDS, summary } from "@/lib/search";
import { clock, longDay, rupees, shortDay } from "@/lib/when";


const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

async function asked({ params, searchParams }: PageProps<"/in/[city]">) {
  const [{ city: slug }, q] = await Promise.all([params, searchParams]);
  const k = one(q.kind);
  const kind: Kind = k === "cricket" || k === "football" || k === "racing" ? k : "movie";
  const day = /^\d{4}-\d{2}-\d{2}$/.test(one(q.day) ?? "") ? one(q.day) : undefined;
  return { slug, kind, day, language: one(q.language), looking: !!(q.film || q.cinema) };
}

export async function generateMetadata(props: PageProps<"/in/[city]">): Promise<Metadata> {
  const { slug, kind, day } = await asked(props);
  // Word for word what the page asks for, so it's only fetched once.
  const { city, events } = await getListings(slug, kind, day);
  return summary(city.name, city.slug, kind, events[0]?.venues[0].name);
}

export default async function InCity(props: PageProps<"/in/[city]">) {
  const { slug, kind, day, language, looking } = await asked(props);
  const { city, kinds, days, day: open, events: all } = await getListings(slug, kind, day);
  // In the order the films come, so the city's own language leads.
  const languages = kind === "movie" ? Map.groupBy(all.filter((e) => e.language), (e) => e.language!) : new Map<string, Listed[]>();
  const events = language ? (languages.get(language) ?? []) : all;
  const link = (d?: string, l?: string) => `/in/${city.slug}?${new URLSearchParams({ kind: "movie", ...(d && { day: d }), ...(l && { language: l }) })}`;

  const bar = { city, kind, here: kind === "movie" ? link(day, language) : `/in/${city.slug}?kind=${kind}` };

  return (
    <>
      <Suspense fallback={<TopBar user={undefined} {...bar} />}><Mine {...bar} /></Suspense>
      <main className="mx-auto max-w-6xl px-4 pt-4 pb-20 md:px-8 md:pt-8">
        <h1 className="sr-only">{KINDS[kind]} in {city.name}</h1>
        <nav aria-label="What to watch" className="flex gap-4 md:gap-8">
          {kinds.map((k) => (
            <Link
              key={k}
              href={`/in/${city.slug}?kind=${k}`}
              aria-current={k === kind ? "page" : undefined}
              className={`relative min-h-11 whitespace-nowrap font-bold ${kinds.length > 3 ? "text-[1.75rem]" : "text-4xl"} [font-stretch:80%] md:text-6xl ${k === kind ? "text-white" : "text-neutral-500 hover:text-neutral-200"}`}
            >
              {KINDS[k]}<Tapped />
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
                className={`relative -mb-px flex min-h-12 shrink-0 items-center border-b-2 px-3 first:pl-0 ${d === open ? "border-ivory text-white" : "border-transparent text-neutral-300 hover:text-white"}`}
              >
                {shortDay(`${d}T12:00:00+05:30`)}<Tapped />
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
                className={`relative flex min-h-11 shrink-0 items-center gap-1.5 border-b-2 ${l === (language ?? "") ? "border-ivory text-white" : "border-transparent text-neutral-300 hover:text-white"}`}
              >
                {l || "All"} <span className="text-sm text-neutral-400 tabular-nums">{n}</span><Tapped />
              </Link>
            ))}
          </nav>
        )}

        {language && events.length === 0 ? (
          <p className="mt-10 text-lg">No {language} films on this day. <Link className="underline underline-offset-4" href={link(open ?? undefined)}>See them all</Link>.</p>
        ) : events.length === 0 && <p className="mt-10 text-lg">Nothing is listed here yet. Try another day or <Link className="underline underline-offset-4" href="/cities">another city</Link>.</p>}
        {kind === "movie" ? events.length > 0 && <FilmList films={looking ? events : opening(events)} total={events.length} city={city.slug} day={open!} language={language} /> : <ul>{events.map((e) => <li key={e.slug}><Match match={e} /></li>)}</ul>}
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
      <Foot />
    </>
  );
}

/** The bar with your name on it. The films don't wait for it. */
async function Mine(bar: Omit<ComponentProps<typeof TopBar>, "user">) {
  return <TopBar user={await getUser().catch(() => undefined)} {...bar} />;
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
