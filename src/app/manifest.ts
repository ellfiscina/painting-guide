import type { MetadataRoute } from "next";

// Static export: written once at build time as /manifest.webmanifest.
export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Paint Guide",
    short_name: "Paint Guide",
    description: "Paint from a reference photo: the sketch, the colours and how to mix them.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    // Tablets are used both ways; landscape is the main layout.
    orientation: "any",
    background_color: "#F2F4F0",
    theme_color: "#F2F4F0",
    icons: [
      { src: "/icons/icon-plum-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-plum-512.png", sizes: "512x512", type: "image/png" },
      // The logo stays inside the middle 80 % that Android keeps, so the same art works masked.
      { src: "/icons/icon-plum-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
