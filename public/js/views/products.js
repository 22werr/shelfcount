// Admin: which categories and products exist. Changes apply to everyone at once.
import { call } from "../api.js";
import { $, escapeHtml, plural } from "../dom.js";
import { cleanName } from "../shared/stock.js";
import { confirmSheet } from "../sheets.js";
import { app, categoryById, productById, productsIn } from "../store.js";
import { saveNow, useServerState } from "../sync.js";

export function renderCatalog() {
  const { categories, products } = app.state;
  const selected = $("newProductCategory").value;
  $("newProductCategory").innerHTML = categories.map(({ id, name }) => `<option value="${id}"${id === selected ? " selected" : ""}>${escapeHtml(name)}</option>`).join("");
  $("catalogGroups").innerHTML = categories.map(({ id, name }) => {
    const own = productsIn(id);
    const rows = own.map((product) => `<div class="catalog-product"><span>${escapeHtml(product.name)}</span>
      <button class="catalog-delete" type="button" data-delete-product="${product.id}" aria-label="Delete ${escapeHtml(product.name)}"${products.length === 1 ? " disabled" : ""}>×</button></div>`).join("");
    const deleteAll = own.length < products.length
      ? `<button class="catalog-category-delete" type="button" data-delete-category="${id}">Delete category</button>` : "";
    return `<section class="card catalog-category"><div class="catalog-category-head">
      <strong>${escapeHtml(name)} <span class="section-subtitle">· ${own.length}</span></strong>${deleteAll}</div>
      ${rows || '<div class="catalog-empty">No products in this category yet.</div>'}</section>`;
  }).join("");
}

async function change(body, done) {
  const status = $("catalogStatus");
  status.textContent = "Saving…";
  try {
    if (!await saveNow()) throw new Error("Save the current stock first, then try again.");
    useServerState(await call("/api/catalog", { method: "POST", body }));
    renderCatalog();
    status.textContent = done;
    return true;
  } catch (error) {
    status.textContent = error.message;
    return false;
  }
}

export function bindCatalog() {
  $("newProductForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const name = cleanName($("newProductName").value);
    if (await change({ action: "add-product", name, category: $("newProductCategory").value }, `${name} was added with 0 units.`)) $("newProductName").value = "";
  });
  $("newCategoryForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const name = cleanName($("newCategoryName").value);
    if (await change({ action: "add-category", name }, `${name} was added.`)) $("newCategoryName").value = "";
  });
  $("catalogGroups").addEventListener("click", async (event) => {
    const { deleteProduct, deleteCategory } = (event.target.closest("button") || { dataset: {} }).dataset;
    if (deleteProduct) {
      const { name } = productById(deleteProduct);
      const confirmed = await confirmSheet({ title: `Delete ${name}?`, message: "Its stock and daily sales are removed for everyone.", action: "Delete" });
      if (confirmed) change({ action: "delete-product", id: deleteProduct }, `${name} was deleted.`);
    } else if (deleteCategory) {
      const { name } = categoryById(deleteCategory);
      const confirmed = await confirmSheet({
        title: `Delete ${name}?`,
        message: `${plural(productsIn(deleteCategory).length, "product")} will be removed for everyone, with their stock and daily sales.`,
        action: "Delete"
      });
      if (confirmed) change({ action: "delete-category", id: deleteCategory }, `${name} was deleted.`);
    }
  });
}
