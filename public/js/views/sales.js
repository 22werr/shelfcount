import { $, escapeHtml, formatDays, formatRate, isVisible } from "../dom.js";
import { measuredDailySales, salesSummary } from "../stats.js";
import { app, dailySalesOf, productsIn } from "../store.js";

export function renderSales() {
  if (!isVisible("salesView")) return;
  const summary = salesSummary();
  const measured = measuredDailySales();
  $("salesTotal").textContent = formatRate(summary.rate);
  $("salesSetCount").textContent = `${summary.productsSet} of ${app.state.products.length} set`;
  $("salesCover").textContent = summary.daysOfCover === null ? "No daily rates yet" : `Stock lasts ≈ ${formatDays(summary.daysOfCover)} days`;
  $("salesMeasured").textContent = measured === null ? "" : `Measured avg ${formatRate(measured)} / day`;

  const groups = app.state.categories.filter(({ id }) => productsIn(id).length);
  $("salesCategories").innerHTML = groups.map(({ id, name, color }) => {
    const { rate, stock } = summary.byCategory[id];
    const share = summary.rate ? Math.round((rate / summary.rate) * 100) : 0;
    return `<div class="tile cat-${color}"><span class="tile-name">${escapeHtml(name)}</span><strong>${formatRate(rate)}</strong>
      <div class="meter" aria-hidden="true"><i style="width:${share}%"></i></div>
      <small>${rate ? `≈ ${formatDays(stock / rate)} days left` : "no rate set"}</small></div>`;
  }).join("");
  $("dailySales").innerHTML = groups.map((category) => `<div class="product-group-heading">${escapeHtml(category.name)}</div>` +
    productsIn(category.id).map(({ id, name }) => {
      const rate = dailySalesOf(id);
      return `<div class="sales-row readonly${rate === null ? " unset" : ""}"><span>${escapeHtml(name)}</span><b>${rate === null ? "—" : formatRate(rate)}</b></div>`;
    }).join("")).join("");
}
