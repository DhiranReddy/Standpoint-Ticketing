import { STADIUMS } from "@/venues/stadiums";

/** The race track from above, north at the top. */
export function Loop({ className }: { className?: string }) {
  const { line, width } = STADIUMS["delhi-racing"].circuit!;
  const d = `M${line.map((p) => p.map(Math.round).join(" ")).join("L")}Z`;
  return (
    <svg viewBox="-460 -860 1010 1760" aria-hidden className={className}>
      <path d={d} fill="none" stroke="currentColor" strokeWidth={width * 4} strokeLinejoin="round" />
      <path d="M8 -168 L60 -187" stroke="#c0362f" strokeWidth={26} />
    </svg>
  );
}

/** The ground from above: what the seats will be arranged around. */
export default function Ground({ kind }: { kind: "cricket" | "football" | "racing" }) {
  if (kind === "racing") return <Loop className="w-full" />;
  const line = { fill: "none", stroke: "#e9efe2", strokeWidth: 1 };
  return (
    <svg viewBox="0 0 120 120" aria-hidden className="w-full">
      {kind === "cricket" ? (
        <>
          <defs><clipPath id="oval"><ellipse cx="60" cy="60" rx="54" ry="58" /></clipPath></defs>
          <g clipPath="url(#oval)">
            {[...Array(10)].map((_, i) => <rect key={i} x="0" y={i * 12} width="120" height="12" fill={i % 2 ? "#2f6b34" : "#38793b"} />)}
          </g>
          <ellipse cx="60" cy="60" rx="51" ry="55" {...line} />
          <path d="M39 48a21 21 0 0 1 42 0v24a21 21 0 0 1-42 0z" {...line} strokeDasharray="3 3" />
          <rect x="56" y="46" width="8" height="28" fill="#c8a873" />
          <path d="M55 50h10M55 70h10" {...line} />
        </>
      ) : (
        <>
          {[...Array(8)].map((_, i) => <rect key={i} x="22" y={i * 14 + 4} width="76" height="14" fill={i % 2 ? "#2f6b34" : "#38793b"} />)}
          <g {...line}>
            <path d="M26 8h68v104H26zM26 60h68M42 8v17h36V8M51 8v7h18V8M42 112V95h36v17M51 112v-7h18v7M53 25a9 9 0 0 0 14 0M53 95a9 9 0 0 1 14 0" />
            <circle cx="60" cy="60" r="10" />
          </g>
        </>
      )}
    </svg>
  );
}
