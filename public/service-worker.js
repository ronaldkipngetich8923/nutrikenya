// Minimal service worker: enables installability and shows Web Push
// notifications (order-ready alerts). No offline caching yet -- add a
// cache-first strategy for /css and /icons if you want true offline support.

self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  self.clients.claim();
});

self.addEventListener("push", (event) => {
  let data = { title: "NutriKenya", body: "You have an update." };
  try {
    data = event.data.json();
  } catch (err) {
    /* ignore malformed payloads */
  }
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "/icons/icon-192.png",
    })
  );
});
