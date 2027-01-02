import "server-only";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { patient } from "./patient";
import { upcoming } from "./upcoming";

const API = process.env.API_URL ?? "http://localhost:8010";

export type City = { slug: string; name: string; local_name: string; lang: string };
export type Kind = "movie" | "cricket" | "football" | "racing";
export type Showing = { id: number; starts_at: string; format: string; price_from: number; on_sale_at: string | null };
export type Listed = {
  slug: string; kind: Kind; title: string; local_title: string | null; language: string | null; certificate: string | null;
  minutes: number | null; genre: string | null; about: string; poster: string | null; venues: { name: string; area: string; shows: Showing[] }[];
};
export type Listings = { city: City; kinds: Kind[]; days: string[]; day: string | null; events: Listed[] };
export type Show = {
  id: number; starts_at: string; format: string; on_sale_at: string | null; started: boolean; venue: string; venue_local: string | null; area: string;
  model: string | null; city: string; city_name: string; lang: string; event: string; kind: Kind; title: string;
  language: string | null; certificate: string | null; minutes: number | null; stills: string[] | null; trailer: string | null;
  /** Whether some seats start out taken. */
  presold: boolean;
};
export type Order = { id: string; seats: string[]; amount: number; state: "held" | "expired" | "released" | "paid" | "refund_due" | "refunded"; expires_in: number };
export type SeatStatus = { taken: string[]; order: Order | null };
export type Bought = Order & {
  title: string; event: string; starts_at: string; venue: string; venue_local: string | null; area: string; lang: string; model: string | null; kind: Kind; minutes: number | null;
  tickets: { seat: string; token: string; used_at: string | null }[];
  /** The last moment it can be cancelled, or null if it can't be. */
  cancel_until: string | null;
  cancelled: boolean;
};
export type AtDoor = { seat: string; used_at: string | null; cancelled: boolean; name: string; title: string; starts_at: string; venue: string };
export type User = { name: string; email: string };

const ask = async (path: string) => {
  const cookie = (await cookies()).toString();
  return patient(() => fetch(`${API}/api${path}`, { cache: "no-store", headers: { cookie } }));
};

/** The same for everybody, so Vercel keeps a copy. An old one is shown while a new one is fetched, which also wakes the API. */
const copy = (path: string) => patient(() => fetch(`${API}/api${path}`, { next: { revalidate: 60 } }));

async function get<T>(path: string, from = ask): Promise<T> {
  const r = await from(path);
  if (r.status === 404 || r.status === 422) notFound();
  if (!r.ok) throw new Error(`The API answered ${r.status} for ${path}`);
  return r.json();
}

/** Named in api/main.py. */
const SESSION = "standpoint_session";
export const CITY = "standpoint_city";

export const getCities = () => get<City[]>("/cities", copy);
/** The city this person picked, once they have. Only an account needs the API to know. */
export async function getCity(): Promise<City | null> {
  const jar = await cookies();
  if (jar.has(SESSION)) return get("/city");
  const slug = jar.get(CITY)?.value;
  return (slug && (await getCities()).find((c) => c.slug === slug)) || null;
}
export async function getShow(id: string): Promise<Show> {
  const s = await get<Show>(`/shows/${encodeURIComponent(id)}`, copy);
  return { ...s, started: Date.parse(s.starts_at) < Date.now() };
}
export const getSeats = (id: string) => get<SeatStatus>(`/shows/${encodeURIComponent(id)}/seats`);
export const getOrders = () => get<Bought[]>("/orders");
/** Where to sign in, and which of its projects we are. */
export const getAuth = () => get<{ url: string; project: string }>("/auth", copy);
export const getUser = async () => ((await cookies()).has(SESSION) ? get<User | null>("/me") : null);
export async function getListings(city: string, kind: Kind, day?: string): Promise<Listings> {
  const l = upcoming(await get<Listings>(`/cities/${encodeURIComponent(city)}?${new URLSearchParams({ kind, ...(day && { day }) })}`, copy), Date.now());
  // An old copy may open on a day that's over.
  const later = !l.events.length && l.day && l.days.find((d) => d > l.day!);
  return later ? getListings(city, kind, later) : l;
}

/** Null when the person looking isn't door staff. */
export async function getAtDoor(code: string): Promise<AtDoor | null> {
  const r = await ask(`/door/${encodeURIComponent(code)}`);
  if (r.status === 401) redirect(`/?next=${encodeURIComponent(`/door/${code}`)}`);
  if (r.status === 403) return null;
  if (r.status === 404) notFound();
  if (!r.ok) throw new Error(`The API answered ${r.status} at the door`);
  return r.json();
}
