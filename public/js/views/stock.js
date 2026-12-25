import { $, escapeHtml, formatNumber, timeAgo } from "../dom.js";
import { prefs } from "../prefs.js";
import { STALE_AFTER_MS } from "../config.js";
import { confirmSheet } from "../sheets.js";
import { app, categoryById, countOf, orderedProducts, saveProductOrder, totalStock } from "../store.js";
import { resetStock, setCount } from "../sync.js";
import { productRow, updateList } from "./product-row.js";

export function renderStock() {
  $("stockTotal").textContent = formatNumber(totalStock());
  $("stockProductCount").textContent = app.state.products.length;
  const query = $("search").value.trim().toLowerCase();
  const products = orderedProducts().filter(({ name }) => name.toLowerCase().includes(query));
  if (!products.length) {
    $("products").innerHTML = `<div class="empty-search">No products found${query ? ` for “${escapeHtml(query)}”` : ""}.</div>`;
    return;
  }
  let group = "";
  updateList($("products"), products.map((product) => {
    const heading = product.category === group ? "" : `<div class="product-group-heading">${escapeHtml(categoryById(product.category).name)}</div>`;
    group = product.category;
    return heading + productRow(product, { draggable: prefs.reorder });
  }).join(""));
}

export function renderStockStatus() {
  const { lastUpdatedAt } = app.state;
  const stale = !lastUpdatedAt || Date.now() - lastUpdatedAt > STALE_AFTER_MS;
  $("update").innerHTML = `<div class="update">
    <div class="update-left"><div class="update-label">Last updated</div>
    <div class="update-time">${lastUpdatedAt ? timeAgo(lastUpdatedAt) : "Not updated yet"}</div></div>
    <div class="update-badge${stale ? " stale" : ""}">${stale ? "Out of date" : "Updated"}</div>
  </div>`;
}

export function bindStock() {
  $("search").addEventListener("input", renderStock);

  // The + and − buttons and the number fields work the same in Stock and in a category.
  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-step]");
    if (!button) return;
    const id = button.closest("[data-product]").dataset.product;
    setCount(id, countOf(id) + Number(button.dataset.step) * prefs.step);
  });
  document.addEventListener("change", (event) => {
    if (!event.target.matches(".counter-input")) return;
    const input = event.target;
    const value = Math.max(0, parseInt(input.value, 10) || 0);
    input.value = value;
    setCount(input.closest("[data-product]").dataset.product, value);
  });
  $("resetButton").addEventListener("click", async () => {
    const confirmed = await confirmSheet({
      title: "Reset all stock?",
      message: "Every quantity is set to 0 for everyone using the app.",
      action: "Reset"
    });
    if (confirmed) resetStock();
  });
  bindReordering();
}

/* ---------- Drag to reorder ---------- */

function bindReordering() {
  const list = $("products");
  let drag = null;

  const clearTarget = () => {
    if (drag.over) drag.over.classList.remove("product-drop-target", "product-drop-before", "product-drop-after");
  };

  list.addEventListener("pointerdown", (event) => {
    const handle = event.target.closest("[data-drag-handle]");
    if (!handle || event.button !== 0) return;
    event.preventDefault();
    drag = { row: handle.closest("[data-product]"), over: null, after: false, pointerId: event.pointerId };
    drag.row.classList.add("product-dragging");
    handle.setPointerCapture(event.pointerId);
  });

  list.addEventListener("pointermove", (event) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    clearTarget();
    const hit = document.elementFromPoint(event.clientX, event.clientY);
    const target = hit && hit.closest("#products [data-product]");
    // Products stay inside their category, which is how the list is grouped.
    drag.over = target && target !== drag.row && target.dataset.category === drag.row.dataset.category ? target : null;
    if (!drag.over) return;
    const box = drag.over.getBoundingClientRect();
    drag.after = event.clientY >= box.top + box.height / 2;
    drag.over.classList.add("product-drop-target", drag.after ? "product-drop-after" : "product-drop-before");
  });

  const finish = (event, drop) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    clearTarget();
    drag.row.classList.remove("product-dragging");
    if (drop && drag.over) {
      const id = drag.row.dataset.product;
      const order = app.productOrder.filter((item) => item !== id);
      order.splice(order.indexOf(drag.over.dataset.product) + (drag.after ? 1 : 0), 0, id);
      app.productOrder = order;
      saveProductOrder();
    }
    drag = null;
    renderStock();
  };
  list.addEventListener("pointerup", (event) => finish(event, true));
  list.addEventListener("pointercancel", (event) => finish(event, false));
}
