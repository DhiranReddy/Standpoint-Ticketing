import type { MetadataRoute } from "next";
import { SITE } from "@/lib/search";

export default function robots(): MetadataRoute.Robots {
  return {
    // Every day in every language is hundreds of near-copies of one page, and the free server is tiny.
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/door/", "/*day=", "/*language="] },
    sitemap: `${SITE}/sitemap.xml`,
  };
}
