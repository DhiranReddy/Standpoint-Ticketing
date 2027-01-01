import { getOrders, getUser } from "@/lib/api";
import { calendar } from "@/lib/calendar";

export async function GET(ask: Request, { params }: { params: Promise<{ order: string }> }) {
  const { order } = await params;
  const found = (await getUser()) && (await getOrders()).find((o) => o.id === order && o.state === "paid");
  if (!found) return new Response("No such booking", { status: 404 });
  const site = `https://${ask.headers.get("host")}`;
  return new Response(calendar(found, site), { headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": 'attachment; filename="standpoint.ics"', "cache-control": "no-store" } });
}
