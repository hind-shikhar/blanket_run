/**
 * apps/web/public/sw.js — the minimum that makes this an installable PWA.
 *
 * §11 says "no native mobile app, installable PWA only", and Chrome will not
 * offer Install without a service worker that handles fetch. This is that, and
 * deliberately nothing more.
 *
 * NETWORK FIRST, always. The cache is an offline fallback, never a source of
 * truth: a cache-first worker serves yesterday's JavaScript to a volunteer who
 * is online, which is the exact failure this project spent a day removing from
 * its build. If the network answers, that answer is what renders.
 *
 * §11 also cuts the offline MUTATION queue, so nothing here replays a claim.
 * A claim made with no signal fails honestly and is retried by the volunteer —
 * safely, because claimBundle is idempotent on a derived key (§2.6).
 *
 * Registered from main.tsx in production builds only, so `npm run dev` never
 * has a worker in front of it.
 */

const CACHE = 'blanket-run-shell-v1';
const SHELL = '/index.html';

self.addEventListener('install', (event) => {
  // Take over as soon as this version is installed, so a deploy can never
  // leave an old worker serving an old shell.
  event.waitUntil(caches.open(CACHE).then((c) => c.add(SHELL)).catch(() => undefined));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;

  // Only ever touch same-origin GETs. AppSync and Cognito calls go straight to
  // the network: a cached mutation or a cached token is a correctness bug.
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && req.mode === 'navigate') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(SHELL, copy)).catch(() => undefined);
        }
        return res;
      })
      .catch(async () => {
        // Offline. Navigations get the last shell we saw; everything else fails
        // as it would have anyway.
        if (req.mode === 'navigate') {
          const cached = await caches.match(SHELL);
          if (cached) return cached;
        }
        return Response.error();
      }),
  );
});
