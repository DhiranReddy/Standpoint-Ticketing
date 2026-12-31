import { redirect } from "next/navigation";
import { getCity } from "@/lib/api";

/** Where everyone starts: their own city, or the question if they haven't been asked yet. */
export default async function Start() {
  const city = await getCity();
  redirect(city ? `/in/${city.slug}` : "/cities");
}
