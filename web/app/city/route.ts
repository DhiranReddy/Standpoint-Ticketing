import { cookies } from "next/headers";
import { CITY, getCities } from "@/lib/api";

/** Remembers the city of somebody who isn't signed in, without waiting for the API. Accounts go to its own /api/city. */
export async function POST(request: Request) {
  const form = await request.formData();
  const city = (await getCities()).find((c) => c.slug === form.get("city"));
  if (!city) return new Response("We don't cover that city yet.", { status: 404 });
  (await cookies()).set(CITY, city.slug, { maxAge: 365 * 86400, httpOnly: true, sameSite: "lax", secure: request.url.startsWith("https:"), path: "/" });
  const kind = form.get("kind");
  return new Response(null, { status: 303, headers: { Location: `/in/${city.slug}${kind === "cricket" || kind === "football" ? `?kind=${kind}` : ""}` } });
}
