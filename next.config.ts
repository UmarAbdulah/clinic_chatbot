import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // The dashboard is private, per-user data: don't ask for every page to be prerenderable.
    instantInsights: { validationLevel: "manual-warning" },
  },
  turbopack: {
    // A stray lockfile higher up the disk must not be mistaken for the project root.
    root: import.meta.dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
