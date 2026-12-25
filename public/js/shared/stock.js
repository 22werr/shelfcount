// Stock rules shared by the browser, the demo server and the Cloudflare Worker.
// Everything here is pure: no DOM, no storage, no network.
import { DEFAULT_CATALOG } from "./catalog.js";

export const MAX_NAME_LENGTH = 40;
export const CATEGORY_COLORS = 6;
const MAX_PRODUCTS = 500;
const MAX_CATEGORIES = 20;
const MAX_HISTORY = 200;
// Autosaves in quick succession count as one stock check: it enters the history after 50 quiet minutes.
const SNAPSHOT_AFTER_MS = 50 * 60 * 1000;
// Older days are sent without per-product counts, so the state that clients poll stays small.
const CLIENT_DETAIL_DAYS = 14;

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const isObject = (value) => Boolean(value) && typeof value === "object";
const has = (object, key) => isObject(object) && Object.prototype.hasOwnProperty.call(object, key);
const idsOf = (items) => items.map((item) => item.id);

function wholeUnits(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.floor(number)) : 0;
}

function numberOrNull(value) {
  if (value === null || value === undefined) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

/* ---------- Catalog: { categories: [{ id, name, color }], products: [{ id, name, category }] } ---------- */

export function cleanName(value) {
  return String(value || "").trim().replace(/\s+/g, " ").slice(0, MAX_NAME_LENGTH);
}

// "Crème fraîche 200 g" becomes "creme-fraiche-200-g"; a number is added if that id is taken.
export function createId(name, taken) {
  const base = name.normalize("NFD").toLowerCase().replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "item";
  let id = base;
  for (let number = 2; taken.includes(id); number++) id = `${base}-${number}`;
  return id;
}

function cleanItems(input, limit, isValid = () => true) {
  const seen = new Set();
  return (Array.isArray(input) ? input : []).filter((item) => {
    if (!isObject(item) || !ID.test(item.id) || !cleanName(item.name) || seen.has(item.id) || !isValid(item)) return false;
    seen.add(item.id);
    return true;
  }).slice(0, limit);
}

export function normalizeCatalog(input) {
  const categories = cleanItems(input && input.categories, MAX_CATEGORIES).map(({ id, name, color }, index) => ({
    id, name: cleanName(name), color: color >= 1 && color <= CATEGORY_COLORS ? Math.floor(color) : (index % CATEGORY_COLORS) + 1
  }));
  const known = new Set(idsOf(categories));
  const products = cleanItems(input && input.products, MAX_PRODUCTS, (item) => known.has(item.category))
    .map(({ id, name, category }) => ({ id, name: cleanName(name), category }));
  return products.length ? { categories, products } : structuredClone(DEFAULT_CATALOG);
}

/* ---------- State ---------- */

export function sanitizeCounts(input, products) {
  return Object.fromEntries(products.map(({ id }) => [id, wholeUnits(input && input[id])]));
}

export function sanitizeDailySales(input, products) {
  const clean = {};
  products.forEach(({ id }) => {
    if (!has(input, id)) return;
    const rate = Number(input[id]);
    if (Number.isFinite(rate) && rate >= 0) clean[id] = Math.min(1e6, Math.round(rate * 100) / 100);
  });
  return clean;
}

// Keeps only what was actually recorded: a missing product is not the same as zero units.
function sanitizeRecorded(input, items) {
  const clean = {};
  items.forEach(({ id }) => {
    if (has(input, id) && Number.isFinite(Number(input[id]))) clean[id] = wholeUnits(input[id]);
  });
  return clean;
}

function sanitizeHistory(input) {
  return (Array.isArray(input) ? input : [])
    .filter((point) => point && Number.isFinite(Number(point.t)) && Number.isFinite(Number(point.total)))
    .map((point) => ({
      t: Math.floor(Number(point.t)), total: wholeUnits(point.total), by: String(point.by || "").slice(0, MAX_NAME_LENGTH)
    }))
    .slice(-MAX_HISTORY);
}

function sanitizeDailyHistory(input, { categories, products }) {
  const byDay = new Map();
  (Array.isArray(input) ? input : []).forEach((point) => {
    if (!point || !/^\d{4}-\d{2}-\d{2}$/.test(String(point.day)) || !Number.isFinite(Number(point.total))) return;
    byDay.set(point.day, {
      day: point.day,
      t: wholeUnits(point.t),
      total: wholeUnits(point.total),
      categories: sanitizeRecorded(point.categories, categories),
      products: sanitizeRecorded(point.products, products)
    });
  });
  return Array.from(byDay.values()).sort((a, b) => a.day.localeCompare(b.day));
}

export function normalizeState(input) {
  const source = isObject(input) ? input : {};
  const catalog = normalizeCatalog(source);
  return {
    ...catalog,
    counts: sanitizeCounts(source.counts, catalog.products),
    dailySales: sanitizeDailySales(source.dailySales, catalog.products),
    lastUpdatedAt: numberOrNull(source.lastUpdatedAt),
    lastUpdatedBy: String(source.lastUpdatedBy || "").slice(0, MAX_NAME_LENGTH),
    savedTotal: numberOrNull(source.savedTotal),
    lastRecordedAt: numberOrNull(source.lastRecordedAt),
    history: sanitizeHistory(source.history),
    dailyHistory: sanitizeDailyHistory(source.dailyHistory, catalog)
  };
}

export function blankState(catalog = DEFAULT_CATALOG) {
  return normalizeState(catalog);
}

export function totalOf(counts, products) {
  return products.reduce((total, { id }) => total + Number((counts && counts[id]) || 0), 0);
}

export function dayKey(time) {
  return new Date(time).toISOString().slice(0, 10);
}

/* ---------- History ---------- */

export function dailyPoint({ categories, products }, counts, now) {
  return {
    day: dayKey(now),
    t: now,
    total: totalOf(counts, products),
    categories: Object.fromEntries(categories.map(({ id }) => [id, totalOf(counts, products.filter((item) => item.category === id))])),
    products: sanitizeCounts(counts, products)
  };
}

// One point per day; today's point follows the stock until the day ends. Returns true if anything changed.
export function recordDailySnapshot(state, now) {
  const point = dailyPoint(state, state.counts, now);
  const index = state.dailyHistory.findIndex((entry) => entry.day === point.day);
  if (index === -1) {
    state.dailyHistory.push(point);
    state.dailyHistory.sort((a, b) => a.day.localeCompare(b.day));
    return true;
  }
  const previous = state.dailyHistory[index];
  const changed = previous.total !== point.total || state.products.some(({ id }) => previous.products[id] !== point.products[id]);
  if (changed) state.dailyHistory[index] = point;
  return changed;
}

// Adds the last saved stock to the history once it has stayed unchanged long enough.
export function recordSavedStock(state, now) {
  if (state.savedTotal === null || state.lastUpdatedAt === null) return false;
  if (state.lastRecordedAt === state.lastUpdatedAt) return false;
  if (now - state.lastUpdatedAt < SNAPSHOT_AFTER_MS) return false;
  state.history = [...state.history, { t: state.lastUpdatedAt, total: state.savedTotal, by: state.lastUpdatedBy }]
    .sort((a, b) => a.t - b.t)
    .slice(-MAX_HISTORY);
  state.lastRecordedAt = state.lastUpdatedAt;
  return true;
}

export function updateHistory(state, now) {
  const saved = recordSavedStock(state, now);
  const daily = recordDailySnapshot(state, now);
  return saved || daily;
}

/* ---------- Changes ---------- */

// Each device sends only what it changed; fields it did not send keep their stored value.
// A reset is stored, but it does not count as a stock check in the history.
export function applyWrite(state, body, now, by = "") {
  recordSavedStock(state, now);
  const input = isObject(body) ? body : {};
  const next = {
    ...state,
    counts: sanitizeCounts({ ...state.counts, ...input.counts }, state.products),
    dailySales: sanitizeDailySales({ ...state.dailySales, ...input.dailySales }, state.products)
  };
  if (input.reset !== true) {
    next.lastUpdatedAt = now;
    next.lastUpdatedBy = by;
    next.savedTotal = totalOf(next.counts, next.products);
  }
  recordDailySnapshot(next, now);
  return next;
}

const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();

// Returns { status, state } on success or { status, error } when the change is refused.
export function changeCatalog(state, body, now) {
  const { action, id } = body || {};
  const name = cleanName(body && body.name);
  let { categories, products } = state;

  if (action === "add-product") {
    if (!name) return { status: 400, error: "Enter a product name." };
    if (!idsOf(categories).includes(body.category)) return { status: 400, error: "Choose a category." };
    if (products.length >= MAX_PRODUCTS) return { status: 400, error: "The product list is full." };
    if (products.some((item) => sameName(item.name, name))) return { status: 409, error: "That product already exists." };
    products = [...products, { id: createId(name, idsOf(products)), name, category: body.category }];
  } else if (action === "delete-product") {
    if (!idsOf(products).includes(id)) return { status: 404, error: "Product not found." };
    products = products.filter((item) => item.id !== id);
  } else if (action === "add-category") {
    if (!name) return { status: 400, error: "Enter a category name." };
    if (categories.length >= MAX_CATEGORIES) return { status: 400, error: "The category list is full." };
    if (categories.some((item) => sameName(item.name, name))) return { status: 409, error: "That category already exists." };
    categories = [...categories, { id: createId(name, idsOf(categories)), name, color: (categories.length % CATEGORY_COLORS) + 1 }];
  } else if (action === "delete-category") {
    if (!idsOf(categories).includes(id)) return { status: 404, error: "Category not found." };
    categories = categories.filter((item) => item.id !== id);
    products = products.filter((item) => item.category !== id);
  } else {
    return { status: 400, error: "Unknown catalog action." };
  }
  if (!products.length) return { status: 400, error: "At least one product must remain." };

  const next = normalizeState({ ...state, categories, products });
  if (next.savedTotal !== null) next.savedTotal = totalOf(next.counts, products);
  recordDailySnapshot(next, now);
  return { status: 200, state: next };
}

export function stateForClient(state) {
  const detailFrom = state.dailyHistory.length - CLIENT_DETAIL_DAYS;
  return {
    ...state,
    dailyHistory: state.dailyHistory.map((point, index) => (index >= detailFrom ? point : { ...point, products: {} }))
  };
}
