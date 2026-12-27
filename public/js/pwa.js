// Registers the service worker so the site can be installed from the
// browser (Add to Home Screen), matching PitchIQ's PWA approach.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/service-worker.js").catch((err) => {
      console.warn("Service worker registration failed:", err);
    });
  });
}
