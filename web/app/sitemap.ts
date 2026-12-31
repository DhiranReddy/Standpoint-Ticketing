import type { MetadataRoute } from "next";
import type { Kind } from "@/lib/api";
import { listPath, SITE } from "@/lib/search";
import { STADIUMS } from "@/venues/stadiums";

/** The city lists only. Shows come and go, and their fixtures are invented. */
export default function sitemap(): MetadataRoute.Sitemap {
  // Grounds are called city-kind, and every city has some.
  const grounds = Object.keys(STADIUMS).map((name) => name.split("-") as [string, Kind]);
  const cities = [...new Set(grounds.map(([city]) => city))];
  return ["/", ...cities.map((c) => listPath(c, "movie")), ...grounds.map(([c, kind]) => listPath(c, kind)), "/privacy"].map((path) => ({ url: SITE + path }));
}
