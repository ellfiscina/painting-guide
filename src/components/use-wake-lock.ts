"use client";

import { useEffect } from "react";

/**
 * Keeps the screen on while the component is mounted and `on` (Screen Wake Lock
 * API). The lock is dropped when the page is hidden, so it is asked for
 * again when the page comes back. Does nothing where unsupported.
 */
export function useWakeLock(on = true) {
  useEffect(() => {
    if (!on || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let live = true;
    const request = async () => {
      if (document.visibilityState !== "visible" || (lock && !lock.released)) return;
      try {
        const l = await navigator.wakeLock.request("screen");
        if (live) lock = l;
        else l.release().catch(() => {});
      } catch {
        // Not allowed (low battery, settings): the screen may dim.
      }
    };
    request();
    document.addEventListener("visibilitychange", request);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", request);
      lock?.release().catch(() => {});
    };
  }, [on]);
}
