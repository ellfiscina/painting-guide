"use client";

import { useEffect } from "react";

/**
 * Registers the service worker (public build only; `npm run build` writes
 * out/sw.js), so the app opens without a network after the first visit.
 */
export function RegisterServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // No offline support; everything else still works.
    });
  }, []);
  return null;
}
