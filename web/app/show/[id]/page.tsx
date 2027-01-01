import type { Metadata } from "next";
import Link from "next/link";
import SeatPicker from "@/components/seat-picker";
import { getSeats, getShow } from "@/lib/api";
import { clock, length, longDay, shortDay } from "@/lib/when";
import { HALLS } from "@/venues/cinema";
import { STADIUMS } from "@/venues/stadiums";

export async function generateMetadata({ params }: PageProps<"/show/[id]">): Promise<Metadata> {
  const s = await getShow((await params).id);
  return {
    title: `${s.title} at ${s.venue}`,
    description: `See the view from any seat at ${s.venue} in 3D before you book it. A demo: no real money or tickets.`,
    // Nobody searching for the real match should end up at a made-up one.
    robots: { index: false },
  };
}

export default async function ShowPage({ params, searchParams }: PageProps<"/show/[id]">) {
  const s = await getShow((await params).id);
  const back = `/in/${s.city}?kind=${s.kind}`;
  const stadium = s.model ? STADIUMS[s.model] : undefined;
  const hall = s.model ? HALLS[s.model] : undefined;
  const waits = !!s.on_sale_at && new Date(s.on_sale_at) > new Date();
  if (s.started || waits || (!hall && !stadium)) {
    return (
      <main className="grid min-h-dvh place-items-center p-6">
        <div className="max-w-md">
          <h1 className="text-4xl font-bold [font-stretch:80%]">{s.started ? "This show has started" : "Seats aren't on sale yet"}</h1>
          <p className="mt-2 text-lg">
            {s.title}, {longDay(s.starts_at)}, {clock(s.starts_at)}.
            {!s.started && waits ? ` Seats go on sale ${shortDay(s.on_sale_at!)}, ${clock(s.on_sale_at!)}.` : ""}
          </p>
          <Link href={back} className="mt-4 flex min-h-11 items-center underline underline-offset-4">See what else is on in {s.city_name}</Link>
        </div>
      </main>
    );
  }
  const asked = (await searchParams).seats;
  return (
    <SeatPicker
      status={await getSeats(String(s.id))}
      asked={typeof asked === "string" ? asked.split(",") : []}
      house={stadium ? { stadium: { ...stadium, name: s.venue }, start: s.starts_at } : { hall: { ...hall!, name: s.venue } }}
      show={{
        id: s.id,
        film: s.title,
        media: s.event,
        // Through our own address, because the hall can't read colours from another site's pictures.
        stills: s.stills?.map((u) => `/_next/image?url=${encodeURIComponent(u)}&w=1920&q=75`) ?? [`/films/${s.event}-still.webp`],
        trailer: s.trailer,
        about: [s.language, stadium ? null : s.format, s.certificate, s.minutes && length(s.minutes)].filter(Boolean).join(", "),
        when: `${longDay(s.starts_at)}, ${clock(s.starts_at)}`,
        venueLocal: s.venue_local,
        lang: s.lang,
        model: s.model,
        back,
        city: s.city_name,
        presold: s.presold,
      }}
    />
  );
}
