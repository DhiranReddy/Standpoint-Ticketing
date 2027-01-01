import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import CancelBooking from "@/components/cancel-booking";
import Foot from "@/components/foot";
import TopBar from "@/components/top-bar";
import { getCity, getOrders, getUser, type Bought } from "@/lib/api";
import { clock, longDay, rupees } from "@/lib/when";
import { HALLS, PAPER } from "@/venues/cinema";
import { SEAT_PAPER, STADIUMS } from "@/venues/stadiums";

export const metadata: Metadata = { title: "Your tickets", robots: { index: false } };

/** Cinema seats look like H11. Stadium seats look like C-2-F14: stand, block, seat. */
function describe(model: string | null, seat: string) {
  const [code, block, place] = seat.split("-");
  const stand = model ? STADIUMS[model]?.stands.find((t) => t.code === code) : undefined;
  if (stand) return { big: place, kind: `${stand.name}, block ${block}`, paper: SEAT_PAPER[stand.banks[0].seats[0][0]] };
  const kind = HALLS[model ?? "cinema"].sections.find((s) => s.rows.includes(seat.replace(/\d+/, "")))!.name;
  return { big: seat, kind, paper: PAPER[kind] };
}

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
                {new Date(o.starts_at) > now && <a href={`/tickets/${o.id}/calendar`} download className="mt-4 flex min-h-11 w-fit items-center underline underline-offset-4">Add to calendar</a>}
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

function Ticket({ order, ticket }: { order: Bought; ticket: Bought["tickets"][number] }) {
  const { big, kind, paper } = describe(order.model, ticket.seat);
  return (
    <article className="text-ink">
      <div className={`stub-bottom px-5 pt-4 pb-3 ${paper}`}>
        <p className="flex items-baseline justify-between gap-3 leading-tight font-semibold">
          <span>{order.venue}</span>
          {order.venue_local && <span lang={order.lang} className="shrink-0">{order.venue_local}</span>}
        </p>
        <div className="mt-4 flex items-end justify-between gap-3">
          <h3 className="text-7xl leading-[0.8] font-extrabold tracking-tight [font-stretch:75%]">{big}</h3>
          <p className="text-right leading-tight text-balance">{kind}</p>
        </div>
      </div>
      <div className={`stub-top px-5 pt-5 pb-4 ${paper}`}>
        <Image unoptimized src={`/api/tickets/${ticket.token}.svg`} alt={`Entry code for seat ${ticket.seat}`} width={248} height={248} className={`w-full ${ticket.used_at ? "opacity-15" : ""}`} />
        <p className="mt-3 text-sm">{ticket.used_at ? `Used ${longDay(ticket.used_at)}, ${clock(ticket.used_at)}` : "Show this at the door. It works once."}</p>
      </div>
    </article>
  );
}
