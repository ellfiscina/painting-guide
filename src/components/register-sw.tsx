"use client";

import { useEffect, useState } from "react";

/** Set when the user taps "Update": only then does a new worker reload the page. */
let updating = false;

/**
 * Registers the service worker (public build only; `npm run build` writes
 * out/sw.js), so the app opens without a network after the first visit.
 * When a new version has downloaded, offers to switch to it: otherwise a
 * home-screen app that is never fully closed would keep the old one.
 */
export function RegisterServiceWorker() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    let reg: ServiceWorkerRegistration | null = null;
    // Only an update: the first install has nothing to replace.
    const offer = (sw: ServiceWorker | null) => {
      if (sw && navigator.serviceWorker.controller) setWaiting(sw);
    };
    const check = () => {
      if (document.visibilityState === "visible") void reg?.update().catch(() => {});
    };
    navigator.serviceWorker.register("/sw.js").then((r) => {
      reg = r;
      offer(r.waiting);
      r.addEventListener("updatefound", () => {
        const sw = r.installing;
        sw?.addEventListener("statechange", () => {
          if (sw.state === "installed") offer(sw);
        });
      });
    }).catch(() => {
      // No offline support; everything else still works.
    });
    // A home-screen app can stay open for days: look for updates when it comes back.
    document.addEventListener("visibilitychange", check);
    // The first install also takes control (clients.claim); that must not reload.
    const onChange = () => {
      if (!updating) return;
      updating = false;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onChange);
    return () => {
      document.removeEventListener("visibilitychange", check);
      navigator.serviceWorker.removeEventListener("controllerchange", onChange);
    };
  }, []);

  if (!waiting) return null;
  return (
    <div role="status" className="fixed inset-x-0 bottom-6 z-50 flex justify-center px-6 print:hidden">
      <div className="flex items-center gap-3 rounded-2xl bg-ink py-2 pl-6 pr-2 text-[15px] text-surface shadow-xl">
        <p>A new version of Paint Guide is ready.</p>
        <button type="button" onClick={() => {
          updating = true;
          waiting.postMessage("skip-waiting");
        }}
          className="min-h-12 rounded-full bg-accent px-5 font-medium text-surface">Update</button>
        <button type="button" onClick={() => setWaiting(null)}
          className="min-h-12 rounded-full px-4 text-surface/80">Later</button>
      </div>
    </div>
  );
}
