// Paint Guide service worker: keeps the app on the device so it opens
// without a network after the first visit. Written into out/sw.js by
// scripts/build-sw.mjs, which fills in VERSION and FILES. Photos are never
// cached here; they stay in the page and IndexedDB.

const VERSION = "__VERSION__";
const FILES = __FILES__;
const CACHE = `paint-guide-${VERSION}`;

self.addEventListener("install", (event) => {
  // All or nothing: if any file fails to download, this version doesn't
  // install, and the previous complete copy keeps working offline. The
  // browser tries again on a later visit.
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.all(FILES.map((url) => fetch(url, { cache: "reload" }).then((res) => {
        if (!res.ok) throw new Error(`${url}: ${res.status}`);
        return cache.put(url, clean(res));
      }))),
    ).catch(async (err) => {
      await caches.delete(CACHE);
      throw err;
    }),
  );
});

// The page asks for this when the user taps "Update" on the new-version notice.
self.addEventListener("message", (event) => {
  if (event.data === "skip-waiting") self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("paint-guide-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;

  // Pages and their data: the newest from the network, the saved copy offline.
  if (req.mode === "navigate" || url.searchParams.has("_rsc") || req.headers.get("RSC") === "1") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && req.mode === "navigate") keep(url.pathname, res.clone());
          return res;
        })
        .catch(async () =>
          (await cached(url.pathname)) ??
          (req.mode === "navigate" ? await cached("/") : undefined) ??
          Response.error(),
        ),
    );
    return;
  }

  // Scripts, styles, fonts, icons, sample photos: from the device first.
  // (The worker's script is asked for with ?params=..., which it reads back
  // from its own address, so the query is ignored only to find the file.)
  event.respondWith(
    cached(url.pathname).then(
      (hit) =>
        hit ??
        fetch(req).then((res) => {
          if (res.ok && url.pathname.startsWith("/_next/static/")) keep(url.pathname, res.clone());
          return res;
        }),
    ),
  );
});

/**
 * The saved copy of a file, as a new response with no address of its own,
 * so the page or worker keeps the address it asked for (query included).
 */
async function cached(path) {
  const hit = await caches.match(path, { ignoreSearch: true });
  return hit && new Response(hit.body, { status: hit.status, statusText: hit.statusText, headers: hit.headers });
}

function keep(key, res) {
  caches.open(CACHE).then((cache) => cache.put(key, clean(res))).catch(() => {});
}

// Safari refuses to show a page from a response that followed a redirect.
function clean(res) {
  if (!res.redirected) return res;
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: res.headers });
}
