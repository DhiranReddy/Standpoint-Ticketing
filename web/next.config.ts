import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The browser only ever talks to this site, so the session cookie stays first-party.
  rewrites: async () => [{ source: "/api/:path*", destination: `${process.env.API_URL ?? "http://localhost:8010"}/api/:path*` }],
  poweredByHeader: false,
  // Nobody may put the booking page inside their own.
  headers: async () => [{ source: "/:path*", headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'self'" }, { key: "X-Content-Type-Options", value: "nosniff" }] }],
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
