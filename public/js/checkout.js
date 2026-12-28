// Checkout dialog: Buy now opens a popup with three ways to pay. M-Pesa and
// Airtel Money trigger a PIN prompt straight to the phone (via our own
// /api/checkout/charge + a status poll); Card opens Paystack's own secure
// popup. If Paystack's script can't load, card falls back to a full-page
// redirect to Paystack's hosted checkout.
const form = document.getElementById("checkout-form");
const box = document.getElementById("pay");
const errorEl = document.getElementById("checkout-error");

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

if (form && box) {
  const productId = form.dataset.productId;
  const tabs = [...box.querySelectorAll("[role=tab]")];
  const errorBox = box.querySelector("[data-box-error]");
  let waiting = 0; // bumped whenever the customer moves on, to end stale polling

  const show = (way) => {
    waiting += 1;
    if (errorBox) {
      errorBox.hidden = true;
      errorBox.textContent = "";
    }
    box.querySelectorAll(".pay-way").forEach((s) => {
      s.hidden = s.id !== `way-${way}`;
    });
    if (way !== "wait") {
      tabs.forEach((t) => t.setAttribute("aria-selected", String(t.dataset.way === way)));
    }
  };

  const needsEmail = () => {
    if (form.checkValidity()) return false;
    box.close();
    form.reportValidity();
    return true;
  };

  const open = () => {
    if (needsEmail()) return;
    box.querySelector("[data-pay-email]").textContent = form.email.value.trim() || box.querySelector("[data-pay-email]").textContent;
    show("mpesa");
    if (!box.open) box.showModal();
  };

  box.addEventListener("click", (e) => {
    if (e.target === box) {
      box.close();
      return;
    }
    const pick = e.target.closest("[data-way]");
    if (pick) show(pick.dataset.way);
  });
  box.querySelector("[data-pay-close]").addEventListener("click", () => box.close());
  box.addEventListener("close", () => {
    waiting += 1;
  });
  document.querySelectorAll("[data-pay-open]").forEach((b) => b.addEventListener("click", open));

  const fail = (text) => {
    errorBox.textContent = text;
    errorBox.hidden = false;
    errorBox.scrollIntoView({ block: "nearest" });
  };

  const waitForPayment = async (way, reference) => {
    show("wait");
    const me = waiting;
    box.querySelector("[data-wait-text]").textContent =
      `Enter your ${way === "airtel" ? "Airtel Money" : "M-Pesa"} PIN when your phone asks. Keep this page open.`;
    box.querySelector("[data-wait-back]").onclick = () => show(way);

    const end = Date.now() + 4 * 60000; // a PIN prompt times out after a few minutes
    while (Date.now() < end) {
      await sleep(4000);
      if (me !== waiting) return;
      let state = "open";
      try {
        const res = await fetch(`/api/checkout/status?reference=${encodeURIComponent(reference)}`);
        ({ state } = await res.json());
      } catch (err) {
        // no signal for a moment -- ask again
      }
      if (me !== waiting) return;
      if (state === "paid") {
        window.location.href = `/checkout/success?reference=${encodeURIComponent(reference)}`;
        return;
      }
      if (state === "failed") {
        show(way);
        fail("The payment did not go through. You can try again or pick another way to pay.");
        return;
      }
    }
    show(way);
    fail("We don't see your payment yet. If you have paid, your access opens by itself as soon as it is confirmed.");
  };

  box.querySelectorAll("[data-charge]").forEach((chargeForm) =>
    chargeForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (needsEmail()) return;
      const button = chargeForm.querySelector("button[type=submit]");
      if (button.disabled) return;
      const label = button.textContent;
      const way = chargeForm.dataset.charge;
      const me = waiting;
      button.disabled = true;
      button.textContent = "One moment…";
      if (errorBox) errorBox.hidden = true;

      let order;
      try {
        const res = await fetch("/api/checkout/charge", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            productId,
            email: form.email.value.trim(),
            method: way,
            phone: chargeForm.phone.value.trim(),
          }),
        });
        order = await res.json();
        if (!res.ok) throw new Error(order.error || "Could not start payment");
      } catch (err) {
        button.disabled = false;
        button.textContent = label;
        if (me !== waiting) return;
        fail(err.message);
        return;
      }
      button.disabled = false;
      button.textContent = label;
      if (me !== waiting) return;
      waitForPayment(way, order.reference);
    })
  );

  // Card: Paystack's own inline popup, resumed with an access code so no
  // full-page redirect is needed unless the script failed to load.
  box.querySelector("[data-card]").addEventListener("click", async () => {
    if (needsEmail()) return;
    const button = box.querySelector("[data-card]");
    const label = button.textContent;
    button.disabled = true;
    button.textContent = "Opening secure payment…";
    if (errorBox) errorBox.hidden = true;

    let order;
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId, email: form.email.value.trim(), method: "card" }),
      });
      order = await res.json();
      if (!res.ok) throw new Error(order.error || "Could not start payment");
    } catch (err) {
      button.disabled = false;
      button.textContent = label;
      fail(err.message);
      return;
    }
    button.disabled = false;
    button.textContent = label;

    if (!window.PaystackPop) {
      window.location.href = order.url;
      return;
    }
    // Our own dialog is a native <dialog>, which renders in the browser's
    // "top layer" -- above everything else, including Paystack's injected
    // card-entry iframe, however high its z-index is set. So we have to
    // close ours before Paystack's popup opens, and only reopen it if the
    // customer backs out or something goes wrong.
    box.close();
    try {
      const popup = new window.PaystackPop();
      popup.resumeTransaction(order.accessCode, {
        onSuccess: () => {
          window.location.href = `/checkout/success?reference=${encodeURIComponent(order.reference)}`;
        },
        onCancel: () => {
          waiting += 1; // this reopen shouldn't resume any stale M-Pesa/Airtel poll
          show("card");
          if (!box.open) box.showModal();
        },
        onError: () => {
          window.location.href = order.url;
        },
      });
    } catch (err) {
      waiting += 1;
      show("card");
      if (!box.open) box.showModal();
      window.location.href = order.url;
    }
  });
}
