import { whenSignedOut } from "./api.js";
import { bindNavigation, showFirstView, showView } from "./navigation.js";
import { render } from "./render.js";
import { bindShare } from "./share.js";
import { bindSheets } from "./sheets.js";
import { app, clearSession, loadProductOrder } from "./store.js";
import { keepUnsavedChanges, loadState, startSync } from "./sync.js";
import { $ } from "./dom.js";
import { bindTouch } from "./touch.js";
import { bindBulkEdit } from "./views/bulk.js";
import { bindCharts } from "./views/charts.js";
import { bindCount, closeCount, renderCountButton } from "./views/count.js";
import { renderLastSaved } from "./views/home.js";
import { bindLogin, showLogin } from "./views/login.js";
import { bindCatalog } from "./views/products.js";
import { bindSettings } from "./views/settings.js";
import { bindStock, renderStockStatus } from "./views/stock.js";
import { bindUsers } from "./views/users.js";

[bindSettings, bindLogin, bindNavigation, bindSheets, bindStock, bindCount, bindCharts,
  bindCatalog, bindUsers, bindBulkEdit, bindShare, bindTouch].forEach((bind) => bind());

$("homeHero").addEventListener("click", () => showView("stock"));
$("homeHero").addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") return;
  event.preventDefault();
  showView("stock");
});
$("homeCategories").addEventListener("click", (event) => {
  const row = event.target.closest("button[data-category]");
  if (row) showView("category", { category: row.dataset.category });
});

whenSignedOut(() => {
  closeCount();
  keepUnsavedChanges();
  clearSession();
  showLogin();
});

loadProductOrder();
if (app.token) {
  showFirstView();
  render();
  loadState();
} else {
  showLogin();
}
renderCountButton();
startSync();

// Keeps "Saved 3 min ago" true without redrawing the rest.
setInterval(() => {
  if (!app.token) return;
  renderStockStatus();
  renderLastSaved();
}, 1000);
