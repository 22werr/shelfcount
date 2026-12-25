// The one place that holds what this device knows. Other modules read and change `app` directly.
import { blankState, totalOf } from "./shared/stock.js";
import { can } from "./shared/access.js";
import { read, readJson, remove, write } from "./storage.js";

const SESSION_KEY = "shelfcount-session-v1";
const USER_KEY = "shelfcount-user-v1";
const ORDER_KEY = "shelfcount-product-order-v1";

// The session stays on this device until the token expires (30 days) or the user signs out.
function loadToken() {
  const saved = read(SESSION_KEY) || "";
  return Number(saved.split(".")[0]) > Date.now() ? saved : null;
}

export const app = {
  token: loadToken(),
  user: readJson(USER_KEY),
  state: blankState(),
  loaded: false,

  // null: unknown, true: the server answered, false: it cannot be reached.
  online: null,
  saving: false,
  // The last save got an HTTP error or an answer that did not confirm the quantities.
  saveFailed: false,

  // What was changed here and is not confirmed by the server yet.
  dirtyCounts: new Set(),
  dirtySales: false,
  dirtyVersion: 0,
  pendingReset: false,
  lastLocalUpdate: null,

  productOrder: []
};

export function allowed(permission) {
  return can(app.user && app.user.role, permission);
}

export function hasUnsavedChanges() {
  return app.dirtyCounts.size > 0 || app.dirtySales;
}

export function clearUnsavedChanges() {
  app.dirtyCounts = new Set();
  app.dirtySales = false;
  app.pendingReset = false;
}

export function setSession(token, user) {
  app.token = token;
  write(SESSION_KEY, token);
  if (user) setUser(user);
}

export function setUser(user) {
  app.user = user;
  write(USER_KEY, JSON.stringify(user));
}

export function clearSession() {
  [SESSION_KEY, USER_KEY].forEach(remove);
  Object.assign(app, { token: null, user: null, state: blankState(), loaded: false, online: null, saving: false, saveFailed: false, lastLocalUpdate: null });
  clearUnsavedChanges();
}

/* ---------- Derived values ---------- */

export function countOf(id) {
  return Number(app.state.counts[id] || 0);
}

export function totalStock() {
  return totalOf(app.state.counts, app.state.products);
}

export function productById(id) {
  return app.state.products.find((product) => product.id === id);
}

export function categoryById(id) {
  return app.state.categories.find((category) => category.id === id);
}

export function productsIn(categoryId) {
  return app.state.products.filter((product) => product.category === categoryId);
}

// The daily sales of a product, or null when nobody set one.
export function dailySalesOf(id) {
  const rate = app.state.dailySales[id];
  return rate === undefined ? null : Number(rate);
}

export function daysLeft(id) {
  const rate = dailySalesOf(id);
  return rate > 0 ? countOf(id) / rate : null;
}

/* ---------- Product order (per device) ---------- */

export function loadProductOrder() {
  const saved = readJson(ORDER_KEY);
  const known = Array.isArray(saved) ? saved.filter(productById) : [];
  app.productOrder = Array.from(new Set([...known, ...app.state.products.map(({ id }) => id)]));
}

// Every product, category by category, in the order chosen on this device.
export function orderedProducts() {
  const products = app.productOrder.map(productById).filter(Boolean);
  return app.state.categories.flatMap(({ id }) => products.filter((product) => product.category === id));
}

export function saveProductOrder() {
  write(ORDER_KEY, JSON.stringify(app.productOrder));
}

export function resetProductOrder() {
  remove(ORDER_KEY);
  loadProductOrder();
}
