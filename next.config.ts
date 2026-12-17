import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Static export: the whole app runs in the browser, no server.
  // cacheComponents and partialPrefetching are not supported with output: "export".
  output: "export",
  images: { unoptimized: true },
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
