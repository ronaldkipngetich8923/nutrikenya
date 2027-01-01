// "Notify me when it's ready" opt-in on the checkout-success page. Only
// wired up when the page set window.__pushOrderId/__pushPublicKey (i.e. a
// VAPID key is configured server-side and we have an order to attach the
// subscription to). Defensive/try-catch throughout, same pattern as the
// rest of the site's progressive-enhancement JS.
(function () {
  "use strict";
  try {
    var btn = document.getElementById("push-optin-btn");
    var status = document.getElementById("push-optin-status");
    if (!btn) return;

    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !window.__pushPublicKey || !window.__pushOrderId) {
      btn.style.display = "none";
      return;
    }

    function urlBase64ToUint8Array(base64String) {
      var padding = "=".repeat((4 - (base64String.length % 4)) % 4);
      var base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
      var rawData = window.atob(base64);
      var outputArray = new Uint8Array(rawData.length);
      for (var i = 0; i < rawData.length; i++) outputArray[i] = rawData.charCodeAt(i);
      return outputArray;
    }

    btn.addEventListener("click", function () {
      btn.disabled = true;
      if (status) status.textContent = "Requesting permission\u2026";

      navigator.serviceWorker.ready
        .then(function (registration) {
          return registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(window.__pushPublicKey),
          });
        })
        .then(function (subscription) {
          return fetch("/api/push/subscribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              orderId: window.__pushOrderId,
              subscription: subscription.toJSON(),
            }),
          });
        })
        .then(function (res) {
          if (!res.ok) throw new Error("Subscribe request failed");
          btn.style.display = "none";
          if (status) status.textContent = "Done \u2014 we'll notify you on this device the moment it's ready.";
        })
        .catch(function (err) {
          btn.disabled = false;
          if (status) status.textContent = "Couldn't turn on notifications on this device/browser.";
          console.warn("Push subscribe failed:", err);
        });
    });
  } catch (err) {
    console.warn("Push opt-in setup failed:", err);
  }
})();
