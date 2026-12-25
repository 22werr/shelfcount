// Loads the stock, saves what changed here and picks up what other devices changed.
import { api } from "./api.js";
import { AUTOSAVE_MS, PING_INTERVAL_MS, SYNC_INTERVAL_MS } from "./config.js";
import { wait } from "./dom.js";
import { render, renderSyncStatus } from "./render.js";
import { normalizeState } from "./shared/stock.js";
import { readJson, remove, write } from "./storage.js";
import {
  allowed, app, clearUnsavedChanges, countOf, hasUnsavedChanges, loadProductOrder, productById, setUser, totalStock
} from "./store.js";

const UNSAVED_KEY = "shelfcount-unsaved-v1";
const MAX_RETRY_DELAY_MS = 30000;

let retryDelay = 0;
let nextAttemptAt = 0;

/* ---------- Changes made on this device ---------- */

function changed() {
  app.dirtyVersion += 1;
  render();
}

export function setCount(id, value) {
  if (!allowed("editStock")) return;
  const next = Math.max(0, Math.floor(Number(value)) || 0);
  const previous = countOf(id);
  if (next === previous) return;
  app.state.counts[id] = next;
  app.dirtyCounts.add(id);
  app.lastLocalUpdate = { t: Date.now(), product: id, count: next, change: next - previous, total: totalStock() };
  changed();
}

// rates: { product: units per day }
export function setDailySales(rates) {
  if (!allowed("editSales")) return;
  Object.assign(app.state.dailySales, rates);
  app.dirtySales = true;
  changed();
}

export async function resetStock() {
  if (!allowed("resetStock") || !app.loaded) return;
  await waitForSave();
  app.state.products.forEach(({ id }) => {
    app.state.counts[id] = 0;
    app.dirtyCounts.add(id);
  });
  app.pendingReset = true;
  changed();
  await save();
}

/* ---------- Saving ---------- */

async function waitForSave() {
  while (app.saving) await wait(50);
}

// Saves now, waiting for a save already on its way. Returns true if everything is on the server.
export async function saveNow() {
  await waitForSave();
  if (hasUnsavedChanges()) await save();
  return !hasUnsavedChanges() && !app.saveFailed;
}

function unsavedChanges() {
  const body = {};
  if (app.dirtyCounts.size) {
    body.counts = Object.fromEntries(Array.from(app.dirtyCounts)
      .filter(productById)
      .map((id) => [id, countOf(id)]));
  }
  if (app.dirtySales) body.dailySales = app.state.dailySales;
  if (app.pendingReset) body.reset = true;
  return body;
}

// A save counts only if the server answers with exactly the quantities that were sent.
async function put(body) {
  let response;
  try {
    response = await api("/api/state", { method: "PUT", body });
  } catch {
    return { result: "offline" };
  }
  if (response.status === 401) return { result: "signed-out" };
  if (response.status === 403) return { result: "forbidden" };
  const payload = response.ok ? await response.json().catch(() => null) : null;
  const confirmed = payload && payload.counts &&
    Object.entries(body.counts || {}).every(([id, count]) => Number(payload.counts[id]) === count);
  return confirmed ? { result: "saved", payload } : { result: "failed" };
}

async function save() {
  if (app.saving || !app.loaded || !hasUnsavedChanges()) return;
  app.saving = true;
  renderSyncStatus();
  const body = unsavedChanges();
  const version = app.dirtyVersion;
  try {
    const { result, payload } = await put(body);
    if (result === "signed-out") return;
    app.online = result !== "offline";
    app.saveFailed = result === "failed";

    if (result === "saved") {
      retryDelay = 0;
      nextAttemptAt = 0;
      Object.entries(body.counts || {}).forEach(([id, count]) => {
        if (countOf(id) === count) app.dirtyCounts.delete(id);
      });
      if (version === app.dirtyVersion) app.dirtySales = false;
      app.pendingReset = false;
      mergeRemote(payload);
    } else if (result === "forbidden") {
      // The role changed while editing here: drop the edits and show what the server has.
      clearUnsavedChanges();
      app.loaded = false;
    } else {
      // Wait 2, 4, 8 ... 30 seconds between automatic attempts.
      retryDelay = Math.min(MAX_RETRY_DELAY_MS, retryDelay * 2 || 2000);
      nextAttemptAt = Date.now() + retryDelay;
    }
  } finally {
    app.saving = false;
    renderSyncStatus();
  }
  if (!app.loaded && app.token) await loadState();
}

/* ---------- Loading ---------- */

// Takes the server's data but keeps every edit that is not saved yet.
function mergeRemote(payload, { intro = false } = {}) {
  const remote = normalizeState(payload);
  const local = app.state;
  app.dirtyCounts.forEach((id) => {
    if (id in remote.counts) remote.counts[id] = Number(local.counts[id] || 0);
    else app.dirtyCounts.delete(id);
  });
  if (app.dirtySales) remote.dailySales = local.dailySales;
  app.state = remote;
  if (payload.user) setUser(payload.user);
  loadProductOrder();
  render({ intro });
}

// Used when an action (such as changing the products) already returned the new state.
export function useServerState(payload) {
  mergeRemote(payload);
}

let loading = null;

// Callers that overlap share one request.
export function loadState() {
  loading = loading || fetchState().finally(() => { loading = null; });
  return loading;
}

async function fetchState() {
  const version = app.dirtyVersion;
  try {
    const response = await api("/api/state");
    if (response.status === 401) return;
    if (!response.ok) throw new Error("Could not load the stock.");
    const payload = await response.json();
    const firstLoad = !app.loaded;
    // Something was edited, and maybe saved, while this answer was on its way: it is already old.
    if (!firstLoad && version !== app.dirtyVersion) return;
    if (firstLoad) {
      // Edits made before the first load started from zero and would erase the real stock.
      clearUnsavedChanges();
      app.state = normalizeState(payload);
      if (payload.user) setUser(payload.user);
      restoreUnsavedChanges();
    }
    app.loaded = true;
    app.online = true;
    mergeRemote(payload, { intro: firstLoad });
  } catch {
    app.online = false;
  } finally {
    renderSyncStatus();
  }
}

/* ---------- Edits that survive a lost session ---------- */

export function keepUnsavedChanges() {
  if (app.loaded && app.user && hasUnsavedChanges() && !app.pendingReset) {
    write(UNSAVED_KEY, JSON.stringify({ userId: app.user.id, edits: unsavedChanges() }));
  }
}

function restoreUnsavedChanges() {
  const saved = readJson(UNSAVED_KEY);
  remove(UNSAVED_KEY);
  if (!saved || !saved.edits || !app.user || saved.userId !== app.user.id || !allowed("editStock")) return;
  Object.entries(saved.edits.counts || {}).forEach(([id, count]) => {
    if (!productById(id)) return;
    app.state.counts[id] = Math.max(0, Math.floor(Number(count)) || 0);
    app.dirtyCounts.add(id);
  });
  if (saved.edits.dailySales && allowed("editSales")) {
    Object.assign(app.state.dailySales, saved.edits.dailySales);
    app.dirtySales = true;
  }
}

/* ---------- Timers ---------- */

async function checkServer() {
  if (app.saving) return; // the save itself will tell
  try {
    app.online = (await api("/api/ping")).ok;
  } catch {
    app.online = false;
  }
  renderSyncStatus();
  if (app.online && !app.loaded && app.token) await loadState();
}

export function startSync() {
  checkServer();
  setInterval(checkServer, PING_INTERVAL_MS);
  setInterval(() => {
    if (app.token && Date.now() >= nextAttemptAt) save();
  }, AUTOSAVE_MS);
  setInterval(() => {
    const typing = document.activeElement && document.activeElement.matches(".counter-input");
    if (app.token && !app.saving && !hasUnsavedChanges() && !typing) loadState();
  }, SYNC_INTERVAL_MS);
  window.addEventListener("online", checkServer);
  window.addEventListener("offline", () => {
    app.online = false;
    renderSyncStatus();
  });
}
