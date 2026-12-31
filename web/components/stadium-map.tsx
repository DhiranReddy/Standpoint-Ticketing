"use client";

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { blocksIn, place, RAD, signs, type Colour, type Stadium, type StadiumSeat } from "@/lib/stadium";

type Props = {
  stadium: Stadium; seats: StadiumSeat[]; sold: Set<string>; picked: string[];
  seated: StadiumSeat | null; near: StadiumSeat | null;
  onSeat: (s: StadiumSeat) => void; onNear: (s: StadiumSeat | null) => void;
};

/** Dark enough for white names on top. */
const FILL: Record<Colour, string> = { yellow: "#94690c", red: "#8b2229", blue: "#2b5c9e", orange: "#a83c17", green: "#1c6b4a", mint: "#2f7a66", cream: "#7d6b3e", grey: "#5d6461", sky: "#2a6fa6", navy: "#26365a" };
const PITCH = (s: Stadium) => {
  const [L, W] = (s.field.pitch ?? [105, 68]).map((v) => v / 2);
  return `M${-W} ${-L}H${W}V${L}H${-W}ZM${-W} 0H${W}M9 0A9 9 0 1 1 9 -0.01`;
};
const rowsIn = (seats: StadiumSeat[]) => [...Map.groupBy(seats, (s) => s.row).values()];

/** The ground from above, then one block's rows. */
export default function StadiumMap(props: Props) {
  const { near, seated } = props;
  const at = seated ?? near;
  return (
    <div className="h-full overflow-auto px-4 pt-28 pb-8 md:pt-32">
      {at ? <BlockMap {...props} at={at} /> : props.stadium.circuit ? <TrackPlan {...props} /> : <Plan {...props} />}
    </div>
  );
}

/** The track and its stands, drawn deeper than they are so there is something to press. */
function TrackPlan({ stadium: s, seats, onNear }: Props) {
  const { line, width } = s.circuit!;
  const corner = (b: number, r: number) => {
    const q = place(s, b, r);
    return `${q.x.toFixed(1)} ${q.z.toFixed(1)}`;
  };
  return (
    <svg viewBox="-560 -880 1220 1840" role="group" aria-label="Plan of the circuit, north at the top. Choose a stand." className="mx-auto h-full max-h-[80dvh] min-h-96 w-full">
      <path d={`M${line.map((p) => p.join(" ")).join("L")}Z`} fill="none" stroke="#a9a69e" strokeWidth={width * 1.8} strokeLinejoin="round" />
      {signs(s).map(({ word, stands }) => {
        const m = stands[stands.length >> 1];
        const tiers = stands.length === 2 && stands[0].from === stands[1].from ? 2 : 1;
        const at = place(s, (m.from + m.to) / 2, 110 + 56 * tiers);
        const inside = place(s, (m.from + m.to) / 2, 100);
        return (
          <g key={word}>
            {stands.map((t, i) => {
              const r = 100 + (tiers === 2 ? i * 56 : 0);
              const go = () => {
                const n = Math.ceil(blocksIn(s, t) / 2);
                const block = seats.filter((x) => x.stand === t.code && x.block === n);
                onNear(block[block.length >> 1]);
              };
              return (
                <path
                  key={t.code} role="button" tabIndex={0} aria-label={`${t.name}, ${t.price} rupees`}
                  d={`M${corner(t.from, r)}L${corner(t.to, r)}L${corner(t.to, r + 50)}L${corner(t.from, r + 50)}Z`}
                  fill={FILL[(t.panels ?? ["blue"])[0] === "grey" ? "sky" : (t.panels ?? ["blue"])[0]]} className="cursor-pointer outline-none hover:brightness-125 focus-visible:stroke-white focus-visible:[stroke-width:8]"
                  onClick={go} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), go())}
                />
              );
            })}
            {/* Written on the far side from the track. */}
            <text x={at.x} y={at.z} textAnchor={at.x - inside.x < -20 ? "end" : at.x - inside.x > 20 ? "start" : "middle"} dominantBaseline={Math.abs(at.x - inside.x) > 20 ? "middle" : "hanging"} fontSize={34} fontWeight={600} fill="#fff" className="pointer-events-none">{word}</text>
          </g>
        );
      })}
    </svg>
  );
}

function Plan({ stadium: s, seats, onNear }: Props) {
  // Tiers sit on top of each other in life, so the plan pushes the upper ones outwards.
  const levels = s.stands.map((t) => s.stands.filter((o) => o.banks[0].y < t.banks[0].y - 0.5 && o.from < t.to && o.to > t.from).length);
  const deep = 26;
  const reach = s.field.radius + (s.stretch?.by ?? 0) + 4 + deep * (Math.max(...levels) + 1);
  /** Points round the bowl at one distance out, as an SVG path. */
  const round = (from: number, to: number, r: number) => {
    const n = Math.ceil(Math.abs(to - from) / 3);
    return Array.from({ length: n + 1 }, (_, i) => {
    const q = place(s, from + ((to - from) * i) / n, r);
    return `${q.x.toFixed(2)} ${q.z.toFixed(2)}`;
  }).join(" L");
  };
  const names: ReactNode[] = []; // drawn last, so the next block never covers one
  return (
    <svg viewBox={`${-reach} ${-reach} ${reach * 2} ${reach * 2}`} role="group" aria-label="Plan of the ground, north at the top. Choose a block." className="mx-auto h-full max-h-[80dvh] min-h-80 w-full">
      <path d={`M${round(0, 360, s.field.radius)}Z`} fill="#4c6b38" />
      {s.sport === "cricket"
        ? <rect x={-2} y={-11} width={4} height={22} fill="#c8a873" transform={`rotate(${s.field.turn})`} />
        : <path d={PITCH(s)} fill="none" stroke="#fff" strokeOpacity={0.7} transform={`rotate(${s.field.turn})`} />}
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
        const middle = place(s, (t.from + t.to) / 2, (r0 + r1) / 2);
        names.push(<text key={t.code} x={middle.x} y={middle.z} textAnchor="middle" dominantBaseline="middle" fontSize={7.5} fontWeight={600} fill="#fff" className="pointer-events-none">{word.length * 4.2 < room ? word : t.code}</text>);
        return (
          <g key={t.code}>
            {Array.from({ length: n }, (_, b) => {
              const [from, to] = [t.from + wide * b + 0.35, t.from + wide * (b + 1) - 0.35];
              const go = () => {
                const inside = seats.filter((x) => x.stand === t.code && x.block === b + 1);
                onNear(inside[Math.floor(inside.length / 2)]);
              };
              return (
                <path
                  key={b} role="button" tabIndex={0} aria-label={`${t.name}, block ${b + 1}, ${t.price} rupees`}
                  d={`M${round(from, to, r1)} L${round(to, from, r0)}Z`}
                  fill={FILL[t.panels?.[b % t.panels.length] ?? t.banks[0].seats.at(-1)![0]]} className="cursor-pointer outline-none hover:brightness-125 focus-visible:stroke-white focus-visible:[stroke-width:1.5]"
                  onClick={go} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), go())}
                />
              );
            })}
          </g>
        );
      })}
      {names}
      <text y={-s.field.radius + 10} textAnchor="middle" fontSize={7} fill="#e9efe2">North</text>
    </svg>
  );
}

function BlockMap({ stadium, seats, sold, picked, seated, at, onSeat, onNear }: Props & { at: StadiumSeat }) {
  const box = useRef<HTMLDivElement>(null);
  const block = seats.filter((s) => s.stand === at.stand && s.block === at.block);
  const rows = rowsIn(block);
  const [stop, setStop] = useState(at.id);
  const tabStop = block.some((s) => s.id === stop) ? stop : at.id;

  const beside = (step: number) => {
    const next = seats.filter((s) => s.stand === at.stand && s.block === at.block + step);
    return (
      <button type="button" disabled={!next.length} onClick={() => onNear(next[next.length >> 1])} className="min-h-11 px-2 underline underline-offset-4 disabled:invisible">
        Block {at.block + step}
      </button>
    );
  };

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
      <p className="mb-4 flex items-center justify-center gap-3 text-sm text-neutral-300">
        {/* Seat 1 is on the left as you face the front, and so is the next block round. */}
        {beside(1)}
        <span>{at.section}, block {at.block}. The {stadium.circuit ? "track" : "field"} is this way ↑</span>
        {beside(-1)}
      </p>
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
