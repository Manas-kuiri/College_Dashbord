/* Private APIs, HR documents, credentials and dashboard responses are never cached. */
const CACHE = "rc-public-v4";
self.addEventListener("install", (event) =>
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) =>
        c.addAll([
          "/offline.html",
          "/offline.js",
          "/favicon.svg",
          "/branding/raghunathpur-college-logo.png",
        ]),
      ),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("rc-public-") && k !== CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  ),
);
self.addEventListener("fetch", (event) => {
  const request = event.request,
    url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname === "/api/public-campus") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(CACHE).then((c) => c.put(request, copy));
          }
          return response;
        })
        .catch(() =>
          caches
            .match(request)
            .then((r) => r || Response.json({ items: [], cached: false })),
        ),
    );
    return;
  }
  if (url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate")
    event.respondWith(
      fetch(request).catch(() => caches.match("/offline.html")),
    );
  else if (
    [
      "/offline.js",
      "/favicon.svg",
      "/branding/raghunathpur-college-logo.png",
    ].includes(url.pathname)
  )
    event.respondWith(caches.match(request).then((r) => r || fetch(request)));
});
