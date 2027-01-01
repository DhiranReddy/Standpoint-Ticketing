"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Bought } from "@/lib/api";
import { googleCalendar } from "@/lib/calendar";
import { rupees } from "@/lib/when";
import Ticket from "./ticket";

/** How paying ended: a booking, money going back, or no word from Razorpay yet. */
export type Outcome = Bought | "refund" | "unsure";

type Props = {
  title: string; when: string; amount: number; seats: string[]; outcome: Outcome | null;
  place: Pick<Bought, "venue" | "venue_local" | "lang" | "model">;
};

/** Where you go once you've paid. The ticket starts to print at once, and its code only comes out when the money is confirmed. */
export default function TicketMachine({ title, when, amount, seats, outcome, place }: Props) {
  const booked = typeof outcome === "object" ? outcome : null;
  const failed = typeof outcome === "string";
  const heading = useRef<HTMLHeadingElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    heading.current!.focus();
    // A frame inside the slot first, so there's somewhere to move from.
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => setOn(true)));
    return () => cancelAnimationFrame(frame);
  }, []);
  const tickets: { seat: string; token?: string }[] = booked?.tickets ?? seats.map((seat) => ({ seat }));
  const stage = failed ? "back" : booked && on ? "out" : on ? "printing" : "in";
  const [words, more] =
    booked ? ["You're booked", `${title}. ${when}.`]
    : outcome === "refund" ? ["Your money is going back", `Someone else got ${seats.length === 1 ? "that seat" : "those seats"} before your payment arrived. Your ${rupees(amount)} is being sent back.`]
    : outcome === "unsure" ? ["Still waiting for Razorpay", "It hasn't confirmed your payment yet. Your tickets, or a refund, will show up under Tickets."]
    : [`Printing your ${seats.length === 1 ? "ticket" : "tickets"}`, "Razorpay is confirming your payment."];
  return (
    <main className="flex min-h-dvh flex-col items-center justify-end overflow-x-hidden bg-black text-white md:justify-center">
      <ul className="machine-slot flex max-w-full gap-4 overflow-x-auto overflow-y-hidden px-4 pt-6" data-stage={stage} aria-hidden={!booked}>
        {tickets.map((t, i) => (
          <li key={t.seat} className="machine-ticket relative w-60 shrink-0" style={{ "--nth": Math.min(i, 4) } as React.CSSProperties}>
            <Ticket order={booked ?? place} ticket={t} now />
            {booked && <p aria-hidden className="machine-stamp absolute right-4 bottom-5 border-4 border-velvet px-2 pt-1 text-3xl leading-none font-extrabold text-velvet [font-stretch:75%]">PAID</p>}
          </li>
        ))}
      </ul>
      {/* The machine's face, painted like a station board. Tickets come up from behind it. */}
      <div className="relative z-10 w-full bg-board p-1.5 text-black md:max-w-3xl">
        <div className="border-2 border-black px-4 pt-4 pb-4 md:px-6">
          <div role="status">
            <h1 ref={heading} tabIndex={-1} className="text-4xl leading-none font-bold outline-none [font-stretch:80%] md:text-5xl">{words}</h1>
            <p className="mt-2 text-lg leading-snug">{more}</p>
          </div>
          {/* Keeps its height while empty, so the tickets don't jump when the buttons come. */}
          <div className="mt-4 flex min-h-25 flex-wrap content-start items-center gap-x-5 gap-y-2 md:min-h-12">
            {outcome && (
              <Link href="/tickets" className="flex min-h-12 items-center bg-black px-8 text-lg font-semibold text-white hover:bg-neutral-800">Done</Link>
            )}
            {booked && (
              <div className="flex items-center gap-x-4">
                <p>Add to</p>
                <a href={googleCalendar(booked, location.origin)} target="_blank" rel="noreferrer" className={LINK}>Google Calendar</a>
                <a href={`/tickets/${booked.id}/calendar`} download className={LINK}>Apple Calendar</a>
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

const LINK = "flex min-h-11 items-center font-semibold underline underline-offset-4";
