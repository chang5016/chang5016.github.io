// PWA 的離線外殼：電腦沒開時 APP 仍能打開並顯示連線狀態。
// 先抓網路上的最新版，2.5 秒沒回應才用快取，所以更新網站後不會卡在舊版。
const CACHE = "house-v2";
const SHELL = ["/", "/style.css", "/app.js", "/api.js", "/remote.js", "/tvframes.js", "/house.js", "/garage.bin", "/house-medium.woff2", "/house-bold.woff2",
  "/vendor/three.module.min.js", "/manifest.webmanifest", "/icons/icon.svg", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || !SHELL.includes(u.pathname)) return;   // API 永遠直接連線
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const net = fetch(e.request).then(r => { if (r.ok) cache.put(u.pathname, r.clone()); return r; });
    const saved = await cache.match(u.pathname);
    if (!saved) return net;
    const slow = new Promise(ok => setTimeout(ok, 2500, saved));
    return Promise.race([net.catch(() => saved), slow]);
  })());
});
