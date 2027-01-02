/**
 * The service worker, as plain browser code. It keeps three public pages without any restaurant data, the
 * files those pages need, and dish pictures the till has shown. It never stores an API answer or a private page.
 */
export const workerSource = (version: string) => `"use strict";
const VERSION = ${JSON.stringify(version)};
const PAGES = "tableos-pages-" + VERSION;
const ASSETS = "tableos-assets";
const IMAGES = "tableos-images";
const OFFLINE = "/offline";
const TILL = "/offline/pos";
const LOCAL = "/offline/local";
const MAX_ASSETS = 300;
const MAX_IMAGES = 200;
const PAGE_TIMEOUT_MS = 15000;
const STAFF_PAGES = /^\\/(dashboard|kds|admin|login|staff|pos|api\\/session)(\\/|$)/;

const assetsIn = (text) => [...new Set(text.match(/\\/_next\\/static\\/[^"'\\\\ )<>]+/g) || [])];

async function keepPage(cache, path) {
  const page = await fetch(path, { cache: "reload", credentials: "omit" });
  if (!page.ok || page.redirected) throw new Error("Could not prepare " + path);
  const html = await page.clone().text();
  await cache.put(path, page);
  return assetsIn(html);
}

async function keepAssets(cache, urls) {
  const styles = [];
  await Promise.all(urls.map(async (url) => {
    const asset = await fetch(url, { credentials: "omit" });
    if (!asset.ok) throw new Error("Could not prepare " + url);
    if (url.split("?")[0].endsWith(".css")) {
      const text = await asset.clone().text();
      for (const [, file] of text.matchAll(/url\\(["']?([^"')]+\\.woff2[^"')]*)/g)) styles.push(new URL(file, new URL(url, location.origin)).pathname);
    }
    await cache.put(url, asset);
  }));
  return styles;
}

/** A new version is used only once it is complete. Until then the old one keeps working. */
self.addEventListener("install", (event) => event.waitUntil((async () => {
  const cache = await caches.open(PAGES);
  const assets = new Set((await Promise.all([OFFLINE, TILL, LOCAL].map((path) => keepPage(cache, path)))).flat());
  const fonts = new Set(await keepAssets(cache, [...assets]));
  await keepAssets(cache, [...fonts].filter((url) => !assets.has(url)));
})().catch(async (error) => { await caches.delete(PAGES); throw error; })));

self.addEventListener("activate", (event) => event.waitUntil((async () => {
  for (const name of await caches.keys()) {
    if (name.startsWith("tableos-") && ![PAGES, ASSETS, IMAGES].includes(name)) await caches.delete(name);
  }
  await self.clients.claim();
})()));

self.addEventListener("message", (event) => {
  if (event.data === "USE_NEW_VERSION") self.skipWaiting();
});

async function trim(name, most) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - most)).map((key) => cache.delete(key)));
}

async function keep(name, request, response, most) {
  try {
    await (await caches.open(name)).put(request, response);
    await trim(name, most);
  } catch {
    // A full disk must not stop the page from loading.
  }
}

async function asset(event) {
  const known = await caches.match(event.request, { ignoreVary: true });
  if (known) return known;
  const response = await fetch(event.request);
  if (response.ok) event.waitUntil(keep(ASSETS, event.request, response.clone(), MAX_ASSETS));
  return response;
}

/** Pictures are fetched in a readable form, because browsers charge megabytes of storage for the other kind. */
async function picture(event) {
  const url = event.request.url;
  const known = await caches.match(url, { ignoreVary: true });
  if (known) return known;
  try {
    const response = await fetch(url, { mode: "cors", credentials: "omit" });
    if (response.ok) event.waitUntil(keep(IMAGES, url, response.clone(), MAX_IMAGES));
    return response;
  } catch {
    return fetch(event.request);
  }
}

const isTill = (path) => path === "/dashboard/pos" || path === TILL;

async function offlinePage(path) {
  return (await caches.match(path, { ignoreSearch: true, ignoreVary: true })) || fetch(path);
}

async function staffPage(event, path) {
  const instead = Response.redirect(isTill(path) ? TILL : OFFLINE + "?from=" + encodeURIComponent(path), 302);
  let timer;
  try {
    const response = await Promise.race([
      fetch(event.request),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("slow")), PAGE_TIMEOUT_MS); }),
    ]);
    return [502, 503, 504].includes(response.status) ? instead : response;
  } catch {
    return instead;
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  const own = url.origin === location.origin;
  if (own && request.mode === "navigate") {
    if (url.pathname === OFFLINE || url.pathname === TILL || url.pathname === LOCAL) event.respondWith(offlinePage(url.pathname));
    else if (STAFF_PAGES.test(url.pathname)) event.respondWith(staffPage(event, url.pathname));
  } else if (own && url.pathname.startsWith("/_next/static/")) {
    event.respondWith(asset(event));
  } else if (request.destination === "image" && !url.pathname.startsWith("/api/") && isTill(new URL(request.referrer || location.href).pathname)) {
    event.respondWith(picture(event));
  }
});
`;
