// SPDX-License-Identifier: HAU
/*
 * CitySweep Driver PWA service worker.
 * Simple lang ito: para installable yung app at may offline shell.
 *
 * Ano ang kina-cache:
 *   - static assets lang: /_next/static/* (JS/CSS/fonts ng build), /images/*, /icons/*, manifest
 *   - yung HTML shell ng /driver pages (static na HTML lang yun, walang laman na data ng user kasi
 *     sa browser kinukuha yung data pagkatapos mag-load)
 *
 * Ano ang HINDI kina-cache, kahit kailan:
 *   - API at auth responses (ibang origin yung API, at nilalaktawan din natin ang /api/* at kahit
 *     anong request na may Authorization header)
 *   - kahit anong hindi GET
 *   - map tiles at report photos (ibang origin, at nag-e-expire yung signed links ng photos)
 *
 * Kapag binago ito, itaas yung VERSION para mabura yung lumang cache.
 */
const VERSION = "v1";
const STATIC_CACHE = `cs-static-${VERSION}`;
const SHELL_CACHE = `cs-shell-${VERSION}`;
const OFFLINE_URL = "/offline.html";
const PRECACHE = [OFFLINE_URL, "/images/logo.png", "/icons/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  // Burahin yung mga lumang version ng cache natin (yung nagsisimula sa "cs-").
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k.startsWith("cs-") && k !== STATIC_CACHE && k !== SHELL_CACHE).map((k) => caches.delete(k)),
      ))
      .then(() => self.clients.claim()),
  );
});

function isStaticAsset(url) {
  return (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/images/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname === "/manifest.webmanifest"
  );
}

const isDriverPage = (url) => url.pathname === "/driver" || url.pathname.startsWith("/driver/");

// Same-origin na successful response lang ang sine-save ("basic"), hindi redirect o error.
const cacheable = (res) => res && res.ok && res.type === "basic" && !res.redirected;

/** Static assets: cache muna. Yung /_next/static may hash sa filename kaya hindi na nagbabago. */
async function staticAsset(event, url) {
  const cache = await caches.open(STATIC_CACHE);
  const hit = await cache.match(event.request);
  const refresh = () =>
    fetch(event.request).then((res) => {
      if (cacheable(res)) cache.put(event.request, res.clone());
      return res;
    });
  if (!hit) return refresh();
  // Yung images/icons/manifest pwedeng mapalitan, kaya ina-update sa background habang cached ang ibinabalik.
  if (!url.pathname.startsWith("/_next/static/")) event.waitUntil(refresh().catch(() => undefined));
  return hit;
}

/** Page load: network muna lagi (para laging bago). Kapag offline, cached shell o offline page. */
async function pageLoad(event, url) {
  try {
    const res = await fetch(event.request);
    if (isDriverPage(url) && cacheable(res)) {
      const cache = await caches.open(SHELL_CACHE);
      event.waitUntil(cache.put(event.request, res.clone()));
    }
    return res;
  } catch {
    if (isDriverPage(url)) {
      const cache = await caches.open(SHELL_CACHE);
      const hit = await cache.match(event.request, { ignoreSearch: true, ignoreVary: true });
      if (hit) return hit;
    }
    const offline = await caches.match(OFFLINE_URL);
    return offline || Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  // Ibang origin (API server, OpenStreetMap tiles, Supabase photos): hindi natin ginagalaw.
  if (url.origin !== self.location.origin) return;
  // Dagdag na ingat: kahit same-origin pa yung API (hal. naka-proxy), hindi pa rin kina-cache.
  if (url.pathname.startsWith("/api/") || req.headers.has("authorization")) return;

  if (req.mode === "navigate") {
    event.respondWith(pageLoad(event, url));
    return;
  }
  // Yung iba pa (hal. RSC data ng Next sa client navigation): diretso sa network, walang cache.
  if (isStaticAsset(url)) event.respondWith(staticAsset(event, url));
});
