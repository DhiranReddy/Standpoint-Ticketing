import Image from "next/image";
import type { Bought } from "@/lib/api";
import { clock, longDay } from "@/lib/when";
import { HALLS, PAPER } from "@/venues/cinema";
import { SEAT_PAPER, STADIUMS } from "@/venues/stadiums";

/** Cinema seats look like H11. Stadium seats look like C-2-F14: stand, block, seat. */
export function describe(model: string | null, seat: string) {
  const [code, block, place] = seat.split("-");
  const stand = model ? STADIUMS[model]?.stands.find((t) => t.code === code) : undefined;
  if (stand) return { big: place, kind: `${stand.name}, block ${block}`, paper: SEAT_PAPER[stand.banks[0].seats[0][0]] };
  const kind = HALLS[model ?? "cinema"].sections.find((s) => s.rows.includes(seat.replace(/\d+/, "")))!.name;
  return { big: seat, kind, paper: PAPER[kind] };
}

type Props = {
  order: Pick<Bought, "venue" | "venue_local" | "lang" | "model">;
  /** Without a token it isn't paid for yet, so there's no code on it. */
  ticket: { seat: string; token?: string; used_at?: string | null };
  /** Just printed: loads the code at once, and leaves room for the stamp. */
  now?: boolean;
};

export default function Ticket({ order, ticket, now }: Props) {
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
        {ticket.token
          ? <Image unoptimized loading={now ? "eager" : "lazy"} src={`/api/tickets/${ticket.token}.svg`} alt={`Entry code for seat ${ticket.seat}`} width={248} height={248} className={`w-full ${ticket.used_at ? "opacity-15" : ""}`} />
          : <div className="aspect-square w-full" />}
        <p className={`mt-3 text-sm ${now ? "pr-24" : ""}`}>{ticket.used_at ? `Used ${longDay(ticket.used_at)}, ${clock(ticket.used_at)}` : "Show this at the door. It works once."}</p>
      </div>
    </article>
  );
}
