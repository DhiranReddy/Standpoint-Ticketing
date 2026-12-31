import "server-only";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";

const API = process.env.API_URL ?? "http://localhost:8010";

export type City = { slug: string; name: string; local_name: string; lang: string };
export type Kind = "movie" | "cricket" | "football";
export type Showing = { id: number; starts_at: string; format: string; price_from: number; on_sale_at: string | null };
export type Listed = {
  slug: string; kind: Kind; title: string; local_title: string | null; language: string | null; certificate: string | null;
  minutes: number | null; genre: string | null; about: string; venues: { name: string; area: string; shows: Showing[] }[];
};
export type Listings = { city: City; kinds: Kind[]; days: string[]; day: string | null; events: Listed[] };
export type Show = {
  id: number; starts_at: string; format: string; on_sale_at: string | null; started: boolean; venue: string; venue_local: string | null; area: string;
  model: string | null; city: string; city_name: string; lang: string; event: string; kind: Kind; title: string;
  language: string | null; certificate: string | null; minutes: number | null;
};
export type User = { name: string; email: string };

async function get<T>(path: string): Promise<T> {
  const r = await fetch(`${API}/api${path}`, { cache: "no-store", headers: { cookie: (await cookies()).toString() } });
  if (r.status === 404 || r.status === 422) notFound();
  if (!r.ok) throw new Error(`The API answered ${r.status} for ${path}`);
  return r.json();
}

export const getCities = () => get<City[]>("/cities");
export const getShow = (id: string) => get<Show>(`/shows/${encodeURIComponent(id)}`);
export const getUser = () => get<User | null>("/me");
export const getListings = (city: string, kind: Kind, day?: string) =>
  get<Listings>(`/cities/${encodeURIComponent(city)}?${new URLSearchParams({ kind, ...(day && { day }) })}`);
