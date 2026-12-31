import type { Stadium } from "@/lib/stadium";
import bengaluruCricket from "./bengaluru-cricket.json";

/** Ticket paper that matches the seats. */
export const SEAT_PAPER = { yellow: "bg-gold", red: "bg-recliner", blue: "bg-silver" };

/** Real grounds' shapes under fictional names. Sources and estimates are in docs/plan-week-3-cricket.md. */
export const STADIUMS: Record<string, Stadium> = {
  "bengaluru-cricket": bengaluruCricket as unknown as Stadium,
};
