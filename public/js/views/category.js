import { $, formatNumber, isVisible } from "../dom.js";
import { totalOf } from "../shared/stock.js";
import { app, categoryById, orderedProducts, totalStock } from "../store.js";
import { productRow, updateList } from "./product-row.js";

let openId = "";

export function openCategory(id) {
  openId = id;
  renderCategory();
}

export function renderCategory() {
  if (!openId || !isVisible("categoryView")) return;
  const category = categoryById(openId);
  const products = orderedProducts().filter((product) => product.category === openId);
  const units = totalOf(app.state.counts, products);
  const total = totalStock();
  $("categoryTitle").textContent = category ? category.name : "Category";
  $("categorySubtitle").textContent = `${total ? Math.round((units / total) * 100) : 0}% of total stock`;
  $("categoryTotal").textContent = formatNumber(units);
  $("categoryCount").textContent = products.length;
  updateList($("categoryProducts"), products.map((product) => productRow(product)).join("") ||
    '<div class="empty">No products in this category.</div>');
}
