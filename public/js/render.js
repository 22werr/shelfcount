// Redraws everything that depends on the stock. Each view skips the work while it is hidden or empty.
import { $ } from "./dom.js";
import { ROLES } from "./shared/access.js";
import { leaveForbiddenView } from "./navigation.js";
import { allowed, app, hasUnsavedChanges } from "./store.js";
import { renderCategory } from "./views/category.js";
import { renderCharts } from "./views/charts.js";
import { renderCountButton } from "./views/count.js";
import { renderHome } from "./views/home.js";
import { renderStock, renderStockStatus } from "./views/stock.js";
import { renderSales } from "./views/sales.js";

export function render({ intro = false } = {}) {
  renderAccess();
  leaveForbiddenView();
  renderHome({ intro });
  renderStockStatus();
  renderStock();
  renderCountButton();
  renderCategory();
  renderSales();
  renderCharts();
  renderSyncStatus();
}

// Hides what the account may not use. The server refuses it as well.
export function renderAccess() {
  document.querySelectorAll("[data-needs]").forEach((element) => {
    element.classList.toggle("not-allowed", !allowed(element.dataset.needs));
  });
  const { user } = app;
  $("accountName").textContent = user ? user.name : "";
  $("accountUsername").textContent = user ? user.username : "";
  $("accountRole").textContent = user ? ROLES[user.role].label : "";
  $("settingsProductsCount").textContent = app.state.products.length;
}

export function renderSyncStatus() {
  let status = ["idle", "Connecting"];
  if (app.online === false) status = ["offline", "Offline"];
  else if (app.saveFailed) status = ["error", "Not saved"];
  else if (app.saving || hasUnsavedChanges()) status = ["saving", "Saving…"];
  else if (app.online && app.loaded) status = ["ok", "Synced"];
  document.querySelectorAll("[data-sync-status]").forEach((pill) => {
    if (pill.dataset.state === status[0]) return;
    [pill.dataset.state, pill.textContent] = status;
  });
}
