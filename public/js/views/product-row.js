import { escapeHtml, formatNumber } from "../dom.js";
import { prefs } from "../prefs.js";
import { allowed, countOf, dailySalesOf, daysLeft } from "../store.js";

const DRAG_ICON = '<svg viewBox="0 0 12 20" aria-hidden="true">' +
  [4, 10, 16].map((y) => `<circle cx="3" cy="${y}" r="1.3"/><circle cx="9" cy="${y}" r="1.3"/>`).join("") + "</svg>";

// How long the stock lasts, as a colour and a sentence.
export function stockLevel(id) {
  const rate = dailySalesOf(id);
  if (rate === null) return null;
  if (rate === 0) return { color: "gray", label: "No daily sales" };
  const days = daysLeft(id);
  if (days < 1) return { color: "red", label: "Less than one day of stock" };
  if (days <= prefs.lowDays) return { color: "orange", label: `One to ${prefs.lowDays} days of stock` };
  return { color: "green", label: `More than ${prefs.lowDays} days of stock` };
}

export function productRow({ id, name, category }, { draggable = false } = {}) {
  const safe = escapeHtml(name);
  const level = stockLevel(id);
  const dot = level
    ? `<span class="stock-status-dot stock-status-dot-${level.color}" role="img" aria-label="${level.label}" title="${level.label}"></span>`
    : '<span class="stock-status-dot" aria-hidden="true"></span>';
  const counter = allowed("editStock")
    ? `<div class="counter">
        <button class="counter-button" type="button" data-step="-1" aria-label="Fewer: ${safe}">−</button>
        <input class="counter-input" type="number" min="0" inputmode="numeric" value="${countOf(id)}" aria-label="${safe}, units">
        <button class="counter-button" type="button" data-step="1" aria-label="More: ${safe}">+</button>
      </div>`
    : `<strong class="counter-readonly">${formatNumber(countOf(id))}</strong>`;
  return `<div class="product" data-product="${id}" data-category="${category}">
    ${draggable ? `<button class="product-drag-handle" type="button" data-drag-handle aria-label="Drag ${safe} to reorder" title="Drag to reorder">${DRAG_ICON}</button>` : ""}
    <div class="product-label">${dot}<span class="product-name">${safe}</span></div>
    ${counter}
  </div>`;
}

// Redraws a list without throwing away what the user is typing in it.
export function updateList(list, html) {
  const active = document.activeElement;
  const input = list.contains(active) && active.matches(".counter-input") ? active : null;
  const id = input && input.closest("[data-product]").dataset.product;
  if (input && input.value !== String(countOf(id))) return;
  list.innerHTML = html;
  const again = id && list.querySelector(`[data-product="${id}"] .counter-input`);
  if (again) again.focus({ preventScroll: true });
}
