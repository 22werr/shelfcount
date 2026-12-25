import { $, isVisible } from "./dom.js";
import { prefs } from "./prefs.js";
import { allowed, app, categoryById } from "./store.js";
import { renderBulkEdit } from "./views/bulk.js";
import { openCategory } from "./views/category.js";
import { renderCharts } from "./views/charts.js";
import { renderHomeDate } from "./views/home.js";
import { renderCatalog } from "./views/products.js";
import { renderStock } from "./views/stock.js";
import { renderSales } from "./views/sales.js";
import { loadUsers } from "./views/users.js";

// Every screen: its element, the tab that stays lit, the permission it needs and what runs when it opens.
const VIEWS = {
  login: { element: "loginView" },
  home: { element: "homeView", tab: "home", open: renderHomeDate },
  category: { element: "categoryView", tab: "home" },
  stock: { element: "stockView", tab: "stock", open: renderStock },
  sales: { element: "salesView", tab: "sales", open: renderSales },
  charts: { element: "chartView", tab: "charts", open: renderCharts },
  settings: { element: "settingsView", tab: "settings" },
  products: { element: "productsView", tab: "settings", needs: "manageProducts", open: renderCatalog },
  users: { element: "usersView", tab: "settings", needs: "manageUsers", open: loadUsers },
  bulk: { element: "bulkView", tab: "settings", needs: "bulkEdit", open: renderBulkEdit }
};

// "#stock" or "#category/dairy". An unknown or forbidden address opens Home.
export function routeFromHash() {
  const [name, category = ""] = window.location.hash.slice(1).split("/");
  const view = VIEWS[name];
  if (!view || name === "login" || (view.needs && !allowed(view.needs))) return { name: "home" };
  if (name === "category" && !categoryById(category)) return { name: "home" };
  return { name, category };
}

export function showView(name, { category = "", keepHistory = false } = {}) {
  const view = VIEWS[name];
  if (view.needs && !allowed(view.needs)) return;
  Object.values(VIEWS).forEach(({ element }) => $(element).classList.toggle("hidden", element !== view.element));
  document.documentElement.classList.toggle("lock-scroll", name === "login" || name === "charts");

  const tabbar = $("tabbar");
  tabbar.classList.toggle("hidden", name === "login");
  tabbar.querySelectorAll("[data-tab]").forEach((tab) => {
    if (tab.dataset.tab === view.tab) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  });

  if (name === "category") openCategory(category);
  else if (view.open) view.open();

  if (!keepHistory && name !== "login") {
    const hash = category ? `#${name}/${category}` : `#${name}`;
    if (window.location.hash !== hash) window.history.pushState(null, "", hash);
  }
  window.scrollTo(0, 0);
}

// An admin may lose the role while a page that needs it is open.
export function leaveForbiddenView() {
  const open = Object.values(VIEWS).find(({ element }) => isVisible(element));
  if (app.user && open && open.needs && !allowed(open.needs)) showView("home");
}

export function showFirstView() {
  if (!window.location.hash) return showView(prefs.start, { keepHistory: true });
  const { name, category } = routeFromHash();
  return showView(name, { category, keepHistory: true });
}

function returnHome() {
  showView("home");
  const home = $("homeView");
  home.classList.remove("home-returning");
  void home.offsetWidth; // restarts the entrance animation
  home.classList.add("home-returning");
  setTimeout(() => home.classList.remove("home-returning"), 650);
}

export function bindNavigation() {
  window.addEventListener("popstate", () => {
    if (!app.token) return;
    const { name, category } = routeFromHash();
    showView(name, { category, keepHistory: true });
  });
  $("tabbar").addEventListener("click", (event) => {
    const tab = event.target.closest("[data-tab]");
    if (!tab || !app.token) return;
    const target = tab.dataset.tab;
    if (!$(VIEWS[target].element).classList.contains("hidden")) window.scrollTo({ top: 0, behavior: "smooth" });
    else if (target === "home") returnHome();
    else showView(target);
  });
  document.addEventListener("click", (event) => {
    const link = event.target.closest("[data-open-view]");
    if (link) showView(link.dataset.openView);
  });
}
