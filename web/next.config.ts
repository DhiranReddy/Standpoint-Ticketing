import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { NextConfig } from "next";

// Changes whenever a 3D file does. lib/asset.ts puts it in their addresses.
const stamp = createHash("sha256");
for (const name of readdirSync("public/venues", { recursive: true, encoding: "utf8" }).sort()) {
  const file = join("public/venues", name);
  if (statSync(file).isFile()) stamp.update(name).update(readFileSync(file));
}

const nextConfig: NextConfig = {
  env: { VENUE_FILES: stamp.digest("hex").slice(0, 12) },
  // The browser only ever talks to this site, so the session cookie stays first-party.
  rewrites: async () => [{ source: "/api/:path*", destination: `${process.env.API_URL ?? "http://localhost:8010"}/api/:path*` }],
  poweredByHeader: false,
  // Set where the site used to live, so old links and tickets lead to where it is now.
  redirects: async () => (process.env.MOVED_TO ? [{ source: "/:path*", destination: `${process.env.MOVED_TO}/:path*`, permanent: true }] : []),
  // Nobody may put the booking page inside their own.
  headers: async () => [
    { source: "/:path*", headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'self'" }, { key: "X-Content-Type-Options", value: "nosniff" }, { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" }, { key: "Strict-Transport-Security", value: "max-age=31536000" }] },
    { source: "/venues/:path*", has: [{ type: "query", key: "v" }], headers: [{ key: "Cache-Control", value: process.env.NODE_ENV === "production" ? "public, max-age=31536000, immutable" : "no-cache" }] },
  ],
  images: { remotePatterns: [new URL("https://image.tmdb.org/t/p/**")] },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
