"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { blocksIn, place, RAD, type Stadium, type StadiumSeat } from "@/lib/stadium";

type Props = {
  stadium: Stadium; seats: StadiumSeat[]; sold: Set<string>; picked: string[];
  seated: StadiumSeat | null; near: StadiumSeat | null;
  onSeat: (s: StadiumSeat) => void; onNear: (s: StadiumSeat | null) => void;
};

const FILL = { yellow: "#a87b14", red: "#8b2229", blue: "#2b5c9e" };
const rowsIn = (seats: StadiumSeat[]) => [...Map.groupBy(seats, (s) => s.row).values()];

/** The ground from above, then one block's rows. */
export default function StadiumMap(props: Props) {
  const { near, seated } = props;
  const at = seated ?? near;
  return (
    <div className="h-full overflow-auto px-4 pt-28 pb-8 md:pt-32">
      {at ? <BlockMap {...props} at={at} /> : <Plan {...props} />}
    </div>
  );
}

function Plan({ stadium: s, seats, onNear }: Props) {
  // Tiers sit on top of each other in life, so the plan pushes the upper ones outwards.
  const levels = s.stands.map((t) => s.stands.filter((o) => o.banks[0].y < t.banks[0].y - 0.5 && o.from < t.to && o.to > t.from).length);
  const deep = 26;
  const reach = s.field.radius + 4 + deep * (Math.max(...levels) + 1);
  return (
    <svg viewBox={`${-reach} ${-reach} ${reach * 2} ${reach * 2}`} role="group" aria-label="Plan of the ground, north at the top. Choose a block." className="mx-auto h-full max-h-[80dvh] min-h-80 w-full">
      <circle r={s.field.radius} fill="#2f6b34" />
      <rect x={-2} y={-11} width={4} height={22} fill="#c8a873" transform={`rotate(${s.field.turn})`} />
      {s.stands.map((t, i) => {
        const most = Math.max(...s.stands.map((o, k) => (o.from < t.to && o.to > t.from ? levels[k] : 0)));
        // Stands with fewer tiers under and over them fill the same ring.
        const high = (deep * (Math.max(...levels) + 1)) / (most + 1);
        const r0 = s.field.radius + 4 + high * levels[i];
        const r1 = r0 + high - 1.5;
        const n = blocksIn(s, t);
        const wide = (t.to - t.from) / n;
        const b0 = ((t.from + t.to) / 2) * RAD;
        const word = t.name.replace(" Stand", "");
        // Text runs across, so the room for it depends on which side of the ground it is.
        const room = Math.abs(Math.cos(b0)) * (t.to - t.from) * RAD * r0 + Math.abs(Math.sin(b0)) * high;
        const middle = place((t.from + t.to) / 2, (r0 + r1) / 2);
        return (
          <g key={t.code}>
            {Array.from({ length: n }, (_, b) => {
              const [from, to] = [t.from + wide * b + 0.35, t.from + wide * (b + 1) - 0.35];
              const p = [place(from, r0), place(from, r1), place(to, r1), place(to, r0)].map((q) => `${q.x} ${q.z}`);
              const go = () => {
                const inside = seats.filter((x) => x.stand === t.code && x.block === b + 1);
                onNear(inside[Math.floor(inside.length / 2)]);
              };
              return (
                <path
                  key={b} role="button" tabIndex={0} aria-label={`${t.name}, block ${b + 1}, ${t.price} rupees`}
                  d={`M${p[0]} L${p[1]} A${r1} ${r1} 0 0 1 ${p[2]} L${p[3]} A${r0} ${r0} 0 0 0 ${p[0]}Z`}
                  fill={FILL[t.banks[0].seats[0][0]]} className="cursor-pointer outline-none hover:brightness-125 focus-visible:stroke-white focus-visible:[stroke-width:1.5]"
                  onClick={go} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), go())}
                />
              );
            })}
            <text x={middle.x} y={middle.z} textAnchor="middle" dominantBaseline="middle" fontSize={7.5} fontWeight={600} fill="#fff" className="pointer-events-none">{word.length * 4.2 < room ? word : t.code}</text>
          </g>
        );
      })}
      <text y={-s.field.radius + 10} textAnchor="middle" fontSize={7} fill="#e9efe2">North</text>
    </svg>
  );
}

function BlockMap({ stadium, seats, sold, picked, seated, at, onSeat }: Props & { at: StadiumSeat }) {
  const box = useRef<HTMLDivElement>(null);
  const block = seats.filter((s) => s.stand === at.stand && s.block === at.block);
  const rows = rowsIn(block);
  const [stop, setStop] = useState(at.id);
  const tabStop = block.some((s) => s.id === stop) ? stop : at.id;

  const move = (e: KeyboardEvent, from: StadiumSeat) => {
    const r = rows.findIndex((row) => row[0].row === from.row);
    const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
    if (!step) return;
    e.preventDefault();
    const row = rows[r + step[0]];
    if (!row) return;
    // Rows further back have more seats, so keep to the same distance from the middle.
    const next = row[step[0] ? Math.min(row.length - 1, Math.max(0, Math.round(from.number - 1 + (row.length - rows[r].length) / 2))) : from.number - 1 + step[1]];
    if (!next) return;
    setStop(next.id);
    box.current!.querySelector<HTMLElement>(`[data-seat="${next.id}"]`)?.focus();
  };

  return (
    <div ref={box} className="mx-auto w-max" role="group" aria-label={`${at.section}, block ${at.block}, ${stadium.name}. Use the arrow keys to move between seats.`}>
      <p className="mb-4 text-center text-sm text-neutral-300">{at.section}, block {at.block}. The field is this way ↑</p>
      {rows.map((row) => (
        <div key={row[0].row} className="flex items-center justify-center gap-3">
          <span aria-hidden className="sticky -left-4 z-10 w-7 bg-black py-2 text-center text-sm text-neutral-300">{row[0].row}</span>
          <div className="flex">
            {row.map((s) => {
              const taken = sold.has(s.id);
              const mine = picked.includes(s.id);
              return (
                <button
                  key={s.id} type="button" data-seat={s.id} tabIndex={s.id === tabStop ? 0 : -1} aria-current={seated?.id === s.id || undefined}
                  aria-label={`Row ${s.row} seat ${s.number}, ${s.price} rupees, ${mine ? "yours" : taken ? "taken" : "free"}`}
                  onKeyDown={(e) => move(e, s)}
                  onClick={() => {
                    setStop(s.id);
                    onSeat(s);
                  }}
                  className="group size-8 p-[2px] outline-none"
                >
                  <span style={mine || taken ? undefined : { background: FILL[s.colour] }} className={`flex h-full items-center justify-center rounded-t-[9px] rounded-b-[3px] text-xs tabular-nums group-hover:brightness-125 group-focus-visible:outline-2 group-focus-visible:outline-white ${mine ? "bg-ivory text-ink" : taken ? "border border-neutral-600 text-neutral-400" : "text-white"} ${seated?.id === s.id ? "outline-2 outline-white" : ""}`}>{s.number}</span>
                </button>
              );
            })}
          </div>
          <span aria-hidden className="w-7" />
        </div>
      ))}
    </div>
  );
}
