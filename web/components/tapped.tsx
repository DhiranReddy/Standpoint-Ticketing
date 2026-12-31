"use client";

import { useLinkStatus } from "next/link";

/** Underlines a tab or showtime the moment it's tapped, while its page is on the way. The link around it must be `relative`. */
export default function Tapped() {
  const { pending } = useLinkStatus();
  return <span aria-hidden className={`absolute inset-x-0 bottom-0 h-1 animate-pulse bg-current ${pending ? "" : "invisible"}`} />;
}
