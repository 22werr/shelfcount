// Shares the stock as plain text, grouped by category, ready for WhatsApp and similar apps.
import { $, formatNumber } from "./dom.js";
import { app, countOf, productsIn, totalStock } from "./store.js";
import { hideToast, showToast } from "./toast.js";

const TITLE = "ShelfCount";

export function buildShareMessage() {
  const date = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const groups = app.state.categories.filter(({ id }) => productsIn(id).length).map(({ id, name }) => [
    `*${name}*`, ...productsIn(id).map((product) => `${product.name}: ${formatNumber(countOf(product.id))}`)
  ].join("\n"));
  return [`${TITLE} · ${date}`, ...groups, `*Total: ${formatNumber(totalStock())} units*`].join("\n\n");
}

async function share() {
  hideToast();
  const text = buildShareMessage();
  if (navigator.share) {
    try {
      await navigator.share({ title: TITLE, text });
      return;
    } catch (error) {
      if (error.name === "AbortError") return; // closed by the user
    }
  }
  // No Web Share here: open WhatsApp with the message filled in. Safari may ask for one more tap.
  if (!window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank")) showToast("Tap to share", { button: true });
}

export function bindShare() {
  $("shareButton").addEventListener("click", share);
  $("toastButton").addEventListener("click", share);
}
