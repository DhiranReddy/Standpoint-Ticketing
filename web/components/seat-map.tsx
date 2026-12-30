"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { viewFrom, type Hall, type Seat } from "@/lib/venue";

type Props = { hall: Hall; seats: Seat[]; sold: Set<string>; picked: string[]; seated: Seat | null; onSeat: (s: Seat) => void };

export default function SeatMap({ hall, seats, sold, picked, seated, onSeat }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [tabStop, setTabStop] = useState(seated?.id ?? seats[0].id);

  useEffect(() => {
    const el = box.current!;
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
  }, []);

  const move = (e: KeyboardEvent, from: Seat) => {
    const rows = hall.sections.flatMap((s) => s.rows);
    let next: Seat | undefined;
    if (e.key === "ArrowLeft") next = seats.find((s) => s.row === from.row && s.number === from.number - 1);
    else if (e.key === "ArrowRight") next = seats.find((s) => s.row === from.row && s.number === from.number + 1);
    else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      const row = rows[rows.indexOf(from.row) + (e.key === "ArrowUp" ? -1 : 1)];
      // Rows differ in length, so go to the seat nearest in space.
      next = seats.filter((s) => s.row === row).sort((a, b) => Math.abs(a.x - from.x) - Math.abs(b.x - from.x))[0];
    } else return;
    e.preventDefault();
    if (!next) return;
    setTabStop(next.id);
    box.current!.querySelector<HTMLElement>(`[data-seat="${next.id}"]`)?.focus();
  };

  return (
    <div ref={box} className="h-full overflow-auto px-4 pt-24 pb-8 md:pt-28">
      <div className="mx-auto w-max" role="group" aria-label={`Seat map, ${hall.name}. Use the arrow keys to move between seats.`}>
        <svg viewBox="0 0 600 40" aria-hidden className="mx-auto mb-1 block w-150">
          <path d="M10 30 Q300 4 590 30" fill="none" stroke="#f3e6d3" strokeWidth="4" strokeLinecap="round" />
        </svg>
        <p className="mb-6 text-center text-sm text-neutral-300">Screen</p>
        {hall.sections.map((section) => (
          <section key={section.name} className="mb-6">
            <h2 className="mb-2 text-center text-sm text-neutral-300">
              {section.name}, ₹{section.price}
            </h2>
            {section.rows.map((row) => {
              const inRow = seats.filter((s) => s.row === row);
              const starts = section.blocks.map((_, i) => section.blocks.slice(0, i).reduce((a, b) => a + b, 0));
              return (
                <div key={row} className="flex items-center justify-center gap-6">
                  <span aria-hidden className="sticky -left-4 z-10 w-7 bg-black py-2 text-center text-sm text-neutral-300">{row}</span>
                  {section.blocks.map((count, b) => (
                    <div key={b} className="flex">
                      {inRow.slice(starts[b], starts[b] + count).map((s) => {
                        const taken = sold.has(s.id);
                        const mine = picked.includes(s.id);
                        const look = mine ? "bg-ivory text-ink" : taken ? "border border-neutral-600 text-neutral-400" : "bg-velvet text-white group-hover:bg-[#a52c37]";
                        return (
                          <button
                            key={s.id}
                            type="button"
                            data-seat={s.id}
                            tabIndex={s.id === tabStop ? 0 : -1}
                            aria-current={seated?.id === s.id || undefined}
                            aria-label={`Row ${s.row} seat ${s.number}, ${s.section}, ${s.price} rupees, view ${viewFrom(s, hall).score} out of 100, ${mine ? "yours" : taken ? "taken" : "free"}`}
                            onKeyDown={(e) => move(e, s)}
                            onClick={() => {
                              setTabStop(s.id);
                              onSeat(s);
                            }}
                            className="group size-8 p-[2px] outline-none"
                          >
                            <span
                              className={`flex h-full items-center justify-center rounded-t-[9px] rounded-b-[3px] text-xs tabular-nums group-focus-visible:outline-2 group-focus-visible:outline-white ${look} ${seated?.id === s.id ? "outline-2 outline-white" : ""}`}
                            >
                              {s.number}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                  <span aria-hidden className="w-7" />
                </div>
              );
            })}
          </section>
        ))}
      </div>
    </div>
  );
}
