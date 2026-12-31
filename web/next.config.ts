import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The browser only ever talks to this site, so the session cookie stays first-party.
  rewrites: async () => [{ source: "/api/:path*", destination: `${process.env.API_URL ?? "http://localhost:8010"}/api/:path*` }],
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
