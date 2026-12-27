document.getElementById("checkout-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target;
  const productId = form.dataset.productId;
  const email = form.email.value;
  const errorEl = document.getElementById("checkout-error");
  const button = form.querySelector("button");

  errorEl.textContent = "";
  button.disabled = true;
  button.textContent = "Redirecting…";

  try {
    const res = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId, email }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Checkout failed");
    window.location.href = data.authorization_url;
  } catch (err) {
    errorEl.textContent = err.message;
    button.disabled = false;
    button.textContent = "Buy now";
  }
});
