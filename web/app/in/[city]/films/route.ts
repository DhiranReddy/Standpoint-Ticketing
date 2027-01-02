import type { NextRequest } from "next/server";
import { getListings } from "@/lib/api";

/** Every film on one day, for the browser to fetch once the page is up. */
export async function GET(request: NextRequest, { params }: RouteContext<"/in/[city]/films">) {
  return Response.json((await getListings((await params).city, "movie", request.nextUrl.searchParams.get("day") ?? undefined)).events);
}
