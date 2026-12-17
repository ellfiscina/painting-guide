import type { MetadataRoute } from "next";

// Static export: written once at build time as /manifest.webmanifest.
export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Paint Guide",
    short_name: "Paint Guide",
    description: "Paint from a reference photo, one colour layer at a time.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    // Tablets are used both ways; landscape is the main layout.
    orientation: "any",
    background_color: "#F5F0E8",
    theme_color: "#F5F0E8",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
