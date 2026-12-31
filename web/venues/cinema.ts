import type { Hall } from "@/lib/venue";
import config from "./cinema.json";

/** A made-up 243-seat hall, used by every cinema. The same file drives tools/bake.py. */
export const cinema: Hall = config;

/** Ticket paper for each class. */
export const PAPER: Record<string, string> = { Silver: "bg-silver", Gold: "bg-gold", Recliner: "bg-recliner" };
