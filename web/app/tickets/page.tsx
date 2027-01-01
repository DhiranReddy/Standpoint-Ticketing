import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import CancelBooking from "@/components/cancel-booking";
import Foot from "@/components/foot";
import Ticket, { describe } from "@/components/ticket";
import TopBar from "@/components/top-bar";
import { getCity, getOrders, getUser } from "@/lib/api";
import { googleCalendar } from "@/lib/calendar";
import { clock, longDay, rupees } from "@/lib/when";

export const metadata: Metadata = { title: "Your tickets", robots: { index: false } };

/** For a sentence. A stadium has the same seat number in every block, so that needs saying too. */
function name(model: string | null, seat: string) {
  const { big, kind } = describe(model, seat);
  return seat.includes("-") ? `${big} (${kind})` : big;
}

export default async function Tickets() {
  const user = await getUser();
  if (!user) redirect("/?next=/tickets");
  const [orders, city] = await Promise.all([getOrders(), getCity()]);
  const now = new Date();
  const site = `https://${(await headers()).get("host")}`;
  return (
    <>
      <TopBar user={user} city={city} here="/tickets" />
      <main className="mx-auto max-w-6xl px-4 pt-4 pb-20 md:px-8 md:pt-8">
        <h1 className="text-4xl font-bold [font-stretch:80%] md:text-6xl">Your tickets</h1>
        {orders.length === 0 && <p className="mt-6 text-lg">Nothing here yet. <Link href="/in" className="underline underline-offset-4">Find something to watch</Link>.</p>}
        {orders.map((o) => (
          <section key={o.id} aria-label={`${o.title}, ${longDay(o.starts_at)}`} className="border-b border-neutral-800 py-8 md:py-10">
            <h2 className="text-3xl leading-none font-bold [font-stretch:80%] md:text-5xl">{o.title}</h2>
            <p className="mt-2 text-neutral-300">{o.venue}, {o.area}. {longDay(o.starts_at)}, {clock(o.starts_at)}</p>
            {o.state === "paid" ? (
              <>
                <ul className="mt-5 flex flex-wrap gap-5">{o.tickets.map((t) => <li key={t.seat} className="w-full max-w-72"><Ticket order={o} ticket={t} /></li>)}</ul>
                {new Date(o.starts_at) > now && (
                  <p className="mt-4 flex flex-wrap items-center gap-x-5">
                    Add to
                    <a href={googleCalendar(o, site)} target="_blank" rel="noreferrer" className="flex min-h-11 items-center underline underline-offset-4">Google Calendar</a>
                    <a href={`/tickets/${o.id}/calendar`} download className="flex min-h-11 items-center underline underline-offset-4">Apple Calendar</a>
                  </p>
                )}
                {o.cancel_until && <CancelBooking order={o.id} title={o.title} seats={o.seats.map((s) => describe(o.model, s).big)} amount={o.amount} until={o.cancel_until} />}
              </>
            ) : (
              <p className="mt-4 max-w-prose text-lg leading-snug">
                {o.cancelled ? `You cancelled this booking for ${o.seats.map((s) => name(o.model, s)).join(", ")}.` : `${o.seats.map((s) => name(o.model, s)).join(", ")} went to someone else before your payment arrived.`} {o.state === "refunded" ? `Your ${rupees(o.amount)} has been sent back.` : `Your ${rupees(o.amount)} is on its way back.`}
              </p>
            )}
          </section>
        ))}
      </main>
      <Foot />
    </>
  );
}
