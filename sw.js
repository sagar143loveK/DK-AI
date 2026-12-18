const CACHE_NAME = "dk-ai-pwa-v5";
const BASE_PATH = "/DK-AI/";
const OFFLINE_URL = "/DK-AI/offline.html";
const INDEX_URL = "/DK-AI/index.html";

const APP_SHELL = [
  "/DK-AI/",
  "/DK-AI/index.html",
  "/DK-AI/styles.css",
  "/DK-AI/app.js",
  "/DK-AI/manifest.webmanifest",
  "/DK-AI/offline.html",
  "/DK-AI/icons/icon-192.png",
  "/DK-AI/icons/icon-512.png",
  "/DK-AI/icons/icon-maskable-512.png"
];

function cleanResponseIfRedirected(res) {
  if (!res || !res.redirected) return Promise.resolve(res);
  const headers = new Headers(res.headers);
  headers.delete("content-encoding");
  headers.delete("content-length");
  return res.clone().arrayBuffer().then(
    (buf) =>
      new Response(buf, {
        status: res.status,
        statusText: res.statusText,
        headers
      })
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(
        APP_SHELL.map(async (assetUrl) => {
          const req = new Request(assetUrl, { cache: "no-cache" });
          const res = await fetch(req);
          if (!res || !res.ok) {
            throw new Error(`Failed to pre-cache ${assetUrl}: ${res ? res.status : "no response"}`);
          }
          const safeRes = await cleanResponseIfRedirected(res);
          await cache.put(assetUrl, safeRes);
        })
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((oldKey) => caches.delete(oldKey))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // Never cache external API traffic (Wikipedia, DuckDuckGo)
  if (url.origin !== self.location.origin) {
    event.respondWith(
      fetch(req).catch(
        () =>
          new Response(JSON.stringify({ offline: true }), {
            status: 503,
            headers: { "Content-Type": "application/json" }
          })
      )
    );
    return;
  }

  // Only handle requests within /DK-AI/ scope
  if (!url.pathname.startsWith(BASE_PATH)) return;

  // Navigation requests: network-first -> cached page -> start_url -> index.html -> offline.html
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then(async (res) => {
          if (res && res.ok) {
            const safeRes = await cleanResponseIfRedirected(res.clone());
            const cache = await caches.open(CACHE_NAME);
            await cache.put(req, safeRes);
          }
          return res;
        })
        .catch(async () => {
          return (
            (await caches.match(req, { ignoreSearch: true })) ||
            (await caches.match(BASE_PATH)) ||
            (await caches.match(INDEX_URL)) ||
            (await caches.match(OFFLINE_URL))
          );
        })
    );
    return;
  }

  // Static app shell assets: cache-first with clean network update & proper 503 fallback offline
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(req)
        .then(async (res) => {
          if (res && res.ok) {
            const safeRes = await cleanResponseIfRedirected(res.clone());
            const cache = await caches.open(CACHE_NAME);
            await cache.put(req, safeRes);
          }
          return res;
        })
        .catch(
          () =>
            new Response("Offline", {
              status: 503,
              statusText: "Service Unavailable"
            })
        );
    })
  );
});
