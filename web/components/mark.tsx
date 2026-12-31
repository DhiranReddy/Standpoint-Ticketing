/** Our sign: a seat, and everything you see from it. */
export default function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 44 32" aria-hidden className={className}>
      <path d="M12 13 L43 1 V25 Z" className="fill-board" />
      <path d="M2 3 H7.5 V19 H19 V25 H15.5 V31 H10.5 V25 H2 Z" fill="currentColor" />
    </svg>
  );
}
