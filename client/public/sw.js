/* Generated into the build with the current asset list and content hash. */
const VERSION = "__ORBITA_VERSION__";
const PRECACHE = /*__ORBITA_PRECACHE__*/ ["./", "./manifest.webmanifest", "./icons/icon-192.png", "./icons/icon-512.png"];
const PREFIX = "orbita-shell-";
const CACHE = PREFIX + VERSION;
const SCOPE = new URL(self.registration.scope);
const SHELL = SCOPE.href;

function absolute(path) {
  return new URL(path, SCOPE).href;
}

const PRECACHED = new Set(PRECACHE.map(absolute));

function isBridge(request, url) {
  return request.headers.has("upgrade") ||
    request.destination === "websocket" ||
    url.protocol === "ws:" || url.protocol === "wss:" ||
    /(^|\/)(pc-bridge|bridge|orbita-bridge|ws|websocket)(\/|$)/i.test(url.pathname);
}

function isLive(url) {
  return /(^|\/)(api|live|telemetry|sse|events)(\/|$)/i.test(url.pathname) ||
    url.pathname === "/orbita-apk.json" || url.pathname === "/orbita-bridge.json";
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(PRECACHE.map((path) => new Request(absolute(path), { cache: "reload" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    // Other apps share this origin: remove only Orbita's own old caches.
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(PREFIX) && key !== CACHE).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

function jsonOffline() {
  return new Response(JSON.stringify({ error: "offline", message: "Нет подключения. Данные в реальном времени недоступны." }), {
    status: 503,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

async function notify(clientId, offline) {
  try {
    const client = clientId ? await self.clients.get(clientId) : null;
    const clients = client ? [client] : await self.clients.matchAll({ type: "window" });
    for (const c of clients) c.postMessage({ type: "orbita-connectivity", offline });
  } catch {
    /* The page may have closed. */
  }
}

async function cached(key) {
  const cache = await caches.open(CACHE);
  return cache.match(key);
}

async function navigation(event) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const response = await fetch(event.request, { signal: controller.signal });
    if (response.status >= 500) {
      const fallback = await cached(SHELL);
      if (fallback) {
        event.waitUntil(notify(event.resultingClientId || event.clientId, true));
        return fallback;
      }
    }
    // Keep the installed shell together with its own versioned assets.
    // A new build installs a new worker and replaces both atomically.
    return response;
  } catch {
    const fallback = await cached(SHELL);
    if (fallback) return fallback;
    return new Response("Нет подключения — Offline", { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } });
  } finally {
    clearTimeout(timer);
  }
}

async function withRange(request, response) {
  const range = request.headers.get("range");
  if (!range || !response || response.status !== 200) return response;
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match || (!match[1] && !match[2])) return response;
  const body = await response.arrayBuffer();
  const size = body.byteLength;
  let start, end;
  if (!match[1]) {
    start = Math.max(0, size - Number(match[2]));
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  }
  if (start >= size || start > end) {
    return new Response(null, { status: 416, headers: { "content-range": "bytes */" + size } });
  }
  const headers = new Headers(response.headers);
  headers.set("content-range", `bytes ${start}-${end}/${size}`);
  headers.set("content-length", String(end - start + 1));
  headers.set("accept-ranges", "bytes");
  return new Response(body.slice(start, end + 1), { status: 206, statusText: "Partial Content", headers });
}

async function staticAsset(event, key) {
  const request = event.request;
  const hit = await cached(key);
  if (hit) return withRange(request, hit);

  // Uncached range requests go straight to the network.
  if (request.headers.has("range")) return fetch(request);
  const response = await fetch(request);
  const type = response.headers.get("content-type") || "";
  if (response.status === 200 && response.type === "basic" && !type.includes("text/html") &&
      !/no-store/i.test(response.headers.get("cache-control") || "")) {
    const copy = response.clone();
    event.waitUntil((async () => {
      try {
        // Do not recreate a cache that a newer worker has already removed.
        if (await caches.has(CACHE)) {
          const cache = await caches.open(CACHE);
          await cache.put(key, copy);
        }
      } catch {
        /* Storage may be full. */
      }
    })());
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);

  // Bridge, WebSockets, visit counting and other origins are never intercepted.
  if (url.origin !== self.location.origin) return;
  if (isBridge(request, url)) return;
  if (url.pathname === new URL("visit", SCOPE).pathname) return;

  if (isLive(url)) {
    if (request.method !== "GET") return;
    // Network-first for live data; live responses are never stored.
    event.respondWith((async () => {
      try {
        const response = await fetch(request, { cache: "no-store" });
        if (response.status < 500) event.waitUntil(notify(event.clientId, false));
        return response;
      } catch {
        event.waitUntil(notify(event.clientId, true));
        return jsonOffline();
      }
    })());
    return;
  }

  if (request.method !== "GET") return;
  if (request.headers.has("authorization")) return;
  if (!url.pathname.startsWith(SCOPE.pathname)) return;

  if (request.mode === "navigate") {
    if (url.pathname === SCOPE.pathname || url.pathname === new URL("index.html", SCOPE).pathname) {
      event.respondWith(navigation(event));
    }
    return;
  }

  const key = url.origin + url.pathname;
  const relative = url.pathname.slice(SCOPE.pathname.length);
  if (relative === "sw.js" || relative.startsWith("splash/")) return;
  const isStatic = /^(assets|icons|audio)\//.test(relative) ||
    relative === "manifest.webmanifest" || relative === "apple-touch-icon.png" || PRECACHED.has(key);
  if (!isStatic) return;
  event.respondWith(staticAsset(event, key));
});
