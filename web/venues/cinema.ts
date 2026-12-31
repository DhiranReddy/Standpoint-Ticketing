import type { Hall } from "@/lib/venue";
import middle from "./cinema.json";
import large from "./cinema_large.json";
import small from "./cinema_small.json";

/** Three made-up halls of 243, 89 and 396 seats. api/catalogue.py says which cinema has which, and the same files drive tools/bake.py. */
export const HALLS: Record<string, Hall> = { cinema: middle, "cinema_small": small, "cinema_large": large };

/** Ticket paper for each class. */
export const PAPER: Record<string, string> = { Silver: "bg-silver", Gold: "bg-gold", Recliner: "bg-recliner" };
