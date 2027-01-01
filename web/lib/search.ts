import type { Kind } from "./api";

/** Where the site is, for the few places that need a whole address. */
const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const SITE = vercel ? `https://${vercel}` : (process.env.RENDER_EXTERNAL_URL ?? "http://localhost:3000");
export const KINDS: Record<Kind, string> = { movie: "Films", cricket: "Cricket", football: "Football", racing: "Formula 1" };

export const listPath = (city: string, kind: Kind) => `/in/${city}${kind === "movie" ? "" : `?kind=${kind}`}`;

/** What a search result says about a city's list. Every day and language of it counts as the same page. */
export function summary(name: string, slug: string, kind: Kind, ground?: string) {
  const what = kind === "movie" ? `Films in ${name}'s cinemas` : `${KINDS[kind]} at ${ground ?? `${name}'s ground`}`;
  return {
    title: `${KINDS[kind]} in ${name}`,
    description: `${what}, with the view from every seat in 3D before you book. A demo: times and prices are made up.`,
    alternates: { canonical: listPath(slug, kind) },
  };
}
