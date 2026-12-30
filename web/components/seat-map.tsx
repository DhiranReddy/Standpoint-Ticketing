"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { viewFrom, type Hall, type Seat } from "@/lib/venue";

type Props = { hall: Hall; seats: Seat[]; sold: Set<string>; picked: string[]; seated: Seat | null; onSeat: (s: Seat) => void };

const SIZE = 30;

export default function SeatMap({ hall, seats, sold, picked, seated, onSeat }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [tabStop, setTabStop] = useState(seated?.id ?? seats[0].id);

  useEffect(() => {
    const el = box.current!;
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
  }, []);

  const move = (e: KeyboardEvent, from: Seat) => {
    const rows = hall.sections.flatMap((s) => s.rows);
    const r = rows.indexOf(from.row);
    let next: Seat | undefined;
    if (e.key === "ArrowLeft") next = seats.find((s) => s.row === from.row && s.number === from.number - 1);
    else if (e.key === "ArrowRight") next = seats.find((s) => s.row === from.row && s.number === from.number + 1);
    else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      const row = rows[r + (e.key === "ArrowUp" ? -1 : 1)];
      // Rows differ in length, so go to the seat nearest in space.
      next = seats.filter((s) => s.row === row).sort((a, b) => Math.abs(a.x - from.x) - Math.abs(b.x - from.x))[0];
    } else return;
    e.preventDefault();
    if (!next) return;
    setTabStop(next.id);
    box.current!.querySelector<HTMLElement>(`[data-seat="${next.id}"]`)?.focus();
  };

  return (
    <div ref={box} className="h-full overflow-auto bg-white p-6">
      <div className="mx-auto w-max" role="group" aria-label={`Seat map, ${hall.name}. Use the arrow keys to move between seats.`}>
        <div className="mx-auto mb-8 w-3/4 text-center text-xs text-neutral-600">
          <div className="mb-2 h-1.5 rounded-full bg-neutral-900" />
          Screen
        </div>
        {hall.sections.map((section) => (
          <section key={section.name} className="mb-6">
            <h3 className="mb-2 text-center text-xs text-neutral-600">
              {section.name} ₹{section.price}
            </h3>
            {section.rows.map((row) => {
              const inRow = seats.filter((s) => s.row === row);
              const starts = section.blocks.map((_, i) => section.blocks.slice(0, i).reduce((a, b) => a + b, 0));
              return (
                <div key={row} className="flex items-center justify-center gap-6">
                  <span aria-hidden className="sticky -left-6 z-10 w-7 bg-white py-2 text-center text-xs text-neutral-600">{row}</span>
                  {section.blocks.map((count, b) => (
                    <div key={b} className="flex">
                      {inRow.slice(starts[b], starts[b] + count).map((s) => {
                        const taken = sold.has(s.id);
                        const mine = picked.includes(s.id);
                        const look = mine
                          ? "bg-[#0070f3] text-white border-[#0070f3]"
                          : taken
                            ? "bg-neutral-600 text-white border-neutral-600"
                            : "bg-white text-neutral-800 border-neutral-400 hover:border-neutral-900";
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
                            style={{ width: SIZE, height: SIZE }}
                            className="group p-0.5 outline-none"
                          >
                            <span
                              className={`flex h-full items-center justify-center rounded-md border text-[11px] tabular-nums group-focus-visible:ring-2 group-focus-visible:ring-[#0070f3] group-focus-visible:ring-offset-1 ${look} ${seated?.id === s.id ? "ring-2 ring-neutral-900 ring-offset-1" : ""}`}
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
