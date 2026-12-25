// Admin: change stock and daily sales for many products, then save everything in one step.
import { $, escapeHtml, plural } from "../dom.js";
import { app, countOf, dailySalesOf, productById, productsIn } from "../store.js";
import { saveNow, setCount, setDailySales } from "../sync.js";
import { showToast } from "../toast.js";

const FIELDS = {
  stock: { label: "Stock", saved: (id) => String(countOf(id)), clean: (value) => Math.max(0, Math.floor(value)) },
  sales: {
    label: "Sold / day",
    saved: (id) => (dailySalesOf(id) === null ? "" : String(dailySalesOf(id))),
    clean: (value) => Math.max(0, Math.round(value * 100) / 100)
  }
};
const OPERATIONS = {
  add: (value, amount) => value + amount,
  subtract: (value, amount) => value - amount,
  set: (value, amount) => amount
};

const inputs = () => Array.from($("bulkRows").querySelectorAll("[data-bulk-field]"));
const isChanged = (input) => input.value !== "" && Number(input.value) !== Number(input.dataset.saved || NaN);

export function renderBulkEdit() {
  const categories = app.state.categories.filter(({ id }) => productsIn(id).length);
  $("bulkGroup").innerHTML = '<option value="all">All products</option>' +
    categories.map(({ id, name }) => `<option value="${id}">${escapeHtml(name)}</option>`).join("");
  $("bulkRows").innerHTML = categories.map((category) => `
    <section class="card bulk-card"><div class="bulk-row bulk-head"><h2>${escapeHtml(category.name)}</h2><span>Stock</span><span>Sold / day</span></div>
    ${productsIn(category.id).map(({ id, name }) => `<div class="bulk-row"><strong>${escapeHtml(name)}</strong>
      ${Object.entries(FIELDS).map(([field, { label, saved }]) => `<input class="field" type="number" min="0" inputmode="decimal"
        step="${field === "stock" ? 1 : 0.1}" value="${saved(id)}" data-saved="${saved(id)}" placeholder="—"
        data-bulk-field="${field}" data-id="${id}" data-category="${category.id}" aria-label="${escapeHtml(name)}, ${label}">`).join("")}
    </div>`).join("")}</section>`).join("");
  updateBar();
}

function updateBar() {
  const changed = inputs().filter((input) => {
    input.classList.toggle("is-changed", isChanged(input));
    return isChanged(input);
  });
  $("bulkSummary").textContent = changed.length ? `${plural(changed.length, "change")} not saved` : "No changes";
  $("bulkSave").disabled = !changed.length;
  $("bulkDiscard").disabled = !changed.length;
}

function applyToMany() {
  const amount = Number($("bulkAmount").value);
  if ($("bulkAmount").value === "" || !(amount >= 0)) {
    $("bulkStatus").textContent = "Enter an amount of 0 or more.";
    return;
  }
  const group = $("bulkGroup").value;
  const field = $("bulkField").value;
  const operation = OPERATIONS[$("bulkOperation").value];
  const targets = inputs().filter((input) => input.dataset.bulkField === field && (group === "all" || input.dataset.category === group));
  targets.forEach((input) => { input.value = FIELDS[field].clean(operation(Number(input.value) || 0, amount)); });
  $("bulkStatus").textContent = `Applied to ${plural(targets.length, "product")}. Check the values, then save.`;
  updateBar();
}

async function saveAll() {
  const changed = inputs().filter(isChanged);
  const rates = {};
  changed.forEach((input) => {
    const { bulkField: field, id } = input.dataset;
    if (!productById(id)) return;
    const value = FIELDS[field].clean(Number(input.value));
    if (field === "stock") setCount(id, value);
    else rates[id] = value;
  });
  if (Object.keys(rates).length) setDailySales(rates);
  $("bulkSave").disabled = true;
  $("bulkStatus").textContent = "Saving…";
  const saved = await saveNow();
  $("bulkStatus").textContent = "";
  renderBulkEdit();
  showToast(saved ? `Saved ${plural(changed.length, "change")}` : "Not saved yet. Trying again automatically.", { duration: 2600 });
}

export function bindBulkEdit() {
  $("bulkRows").addEventListener("input", updateBar);
  $("bulkApply").addEventListener("click", applyToMany);
  $("bulkSave").addEventListener("click", saveAll);
  $("bulkDiscard").addEventListener("click", () => {
    $("bulkStatus").textContent = "";
    renderBulkEdit();
  });
}
