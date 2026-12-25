// Stock count: goes through the products one by one, then shows every difference before saving.
import { $, escapeHtml, formatChange, formatDays, formatNumber, isVisible, plural } from "../dom.js";
import { readJson, remove, write } from "../storage.js";
import { app, categoryById, countOf, daysLeft, orderedProducts, productById, totalStock } from "../store.js";
import { setCount } from "../sync.js";
import { showToast } from "../toast.js";

const DRAFT_KEY = "shelfcount-count-draft-v1";
const DRAFT_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_DIGITS = 6;

// { order: [ids], position, entries: { id: "typed digits" } } while a count is open.
let session = null;

/* ---------- Draft: an interrupted count can be resumed for 12 hours ---------- */

function loadDraft() {
  const draft = readJson(DRAFT_KEY);
  if (!draft || !draft.entries || !app.user || draft.userId !== app.user.id || Date.now() - draft.t > DRAFT_TTL_MS) return null;
  const entries = Object.fromEntries(Object.entries(draft.entries)
    .filter(([id, value]) => productById(id) && /^\d{1,6}$/.test(value)));
  return Object.keys(entries).length ? { position: Number(draft.position) || 0, entries } : null;
}

function saveDraft() {
  if (Object.keys(session.entries).length) {
    write(DRAFT_KEY, JSON.stringify({ t: Date.now(), userId: app.user.id, position: session.position, entries: session.entries }));
  } else {
    remove(DRAFT_KEY);
  }
}

export function renderCountButton() {
  const draft = loadDraft();
  $("startCountLabel").textContent = draft
    ? `Resume count · ${Object.keys(draft.entries).length}/${app.state.products.length}`
    : "Start stock count";
}

/* ---------- Opening and moving ---------- */

function open() {
  const draft = loadDraft() || { position: 0, entries: {} };
  const order = orderedProducts().map(({ id }) => id);
  session = { order, position: Math.min(order.length, draft.position), entries: draft.entries };
  document.documentElement.classList.add("counting", "lock-scroll");
  $("countView").classList.remove("hidden");
  renderSession();
}

export function closeCount() {
  if (!session) return;
  saveDraft();
  session = null;
  $("countView").classList.add("hidden");
  document.documentElement.classList.remove("counting");
  if (!isVisible("chartView") && !isVisible("loginView")) document.documentElement.classList.remove("lock-scroll");
  renderCountButton();
}

function goTo(position) {
  session.position = Math.max(0, Math.min(session.order.length, position));
  saveDraft();
  renderSession();
}

function pressKey(key) {
  if (session.position >= session.order.length) return;
  const id = session.order[session.position];
  const typed = session.entries[id];
  if (key === "same") {
    session.entries[id] = String(countOf(id));
    goTo(session.position + 1);
    return;
  }
  const next = key === "back" ? (typed || "").slice(0, -1) : (typed && typed !== "0" ? typed : "") + key;
  if (next.length > MAX_DIGITS) return;
  if (next === "") delete session.entries[id];
  else session.entries[id] = next;
  if (navigator.vibrate) navigator.vibrate(6);
  saveDraft();
  renderSession();
}

/* ---------- Drawing ---------- */

function differences() {
  return session.order
    .filter((id) => id in session.entries && Number(session.entries[id]) !== countOf(id))
    .map((id) => ({ id, before: countOf(id), after: Number(session.entries[id]) }));
}

function renderSession() {
  const { order, position, entries } = session;
  const reviewing = position >= order.length;
  $("countProgress").textContent = reviewing
    ? `Review · ${Object.keys(entries).length} of ${order.length} counted`
    : `${position + 1} of ${order.length}`;
  $("countSegments").innerHTML = order.map((id, index) => {
    const status = index === position ? "is-current" : id in entries ? "is-done" : "";
    return `<i class="${status}"></i>`;
  }).join("");
  $("countStep").classList.toggle("hidden", reviewing);
  $("countReview").classList.toggle("hidden", !reviewing);
  $("countReviewJump").classList.toggle("hidden", reviewing);
  if (reviewing) renderReview();
  else renderStep(order[position]);
}

function renderStep(id) {
  const before = countOf(id);
  const typed = session.entries[id];
  const counted = typed !== undefined;
  const days = daysLeft(id);
  const { name, category } = productById(id);
  $("countCategory").className = `count-category cat-${categoryById(category).color}`;
  $("countCategory").textContent = categoryById(category).name;
  $("countName").textContent = name;
  $("countMeta").textContent = `Before: ${formatNumber(before)} units${days === null ? "" : ` · ${formatDays(days)} days of sales`}`;
  $("countValue").textContent = formatNumber(counted ? typed : before);
  $("countValue").classList.toggle("is-placeholder", !counted);

  const change = Number(typed) - before;
  const label = $("countDiff");
  label.className = `count-diff ${!counted ? "is-hint" : change > 0 ? "up" : change < 0 ? "down" : "same"}`;
  label.textContent = !counted ? "Type the counted amount" : change ? `${formatChange(change)} vs before` : "No change";

  $("countPrev").disabled = session.position === 0;
  const last = session.position === session.order.length - 1;
  $("countNext").textContent = last ? "Review ›" : counted ? "Next ›" : "Skip ›";
}

function renderReview() {
  const changes = differences();
  const total = totalStock();
  const newTotal = changes.reduce((sum, item) => sum + item.after - item.before, total);
  $("countNewTotal").textContent = `${formatNumber(newTotal)} units`;
  $("countSummaryText").textContent = changes.length
    ? `${newTotal === total ? "Same total" : `${formatChange(newTotal - total)} vs ${formatNumber(total)}`} · ${plural(changes.length, "product")} changed`
    : "Nothing changed";
  $("countChanges").innerHTML = changes.map(({ id, before, after }) => `<button type="button" class="count-change cat-${categoryById(productById(id).category).color}" data-count-jump="${id}">
      <i></i><strong>${escapeHtml(productById(id).name)}</strong><span>${formatNumber(before)} → <b>${formatNumber(after)}</b></span>
      <em class="${after > before ? "up" : "down"}">${formatChange(after - before)}</em>
    </button>`).join("") || '<div class="all-good">Every counted product matches the saved stock.</div>';
  $("countSave").textContent = changes.length ? `Save ${plural(changes.length, "change")}` : "Done";
}

function saveSession() {
  const changes = differences();
  session.entries = {}; // nothing left to resume
  closeCount();
  changes.forEach(({ id, after }) => setCount(id, after));
  if (changes.length) showToast(`Count saved · ${plural(changes.length, "change")}`, { duration: 2600 });
}

export function bindCount() {
  $("startCountButton").addEventListener("click", open);
  $("countClose").addEventListener("click", closeCount);
  $("countPrev").addEventListener("click", () => goTo(session.position - 1));
  $("countNext").addEventListener("click", () => goTo(session.position + 1));
  $("countReviewJump").addEventListener("click", () => goTo(session.order.length));
  $("countReviewBack").addEventListener("click", () => goTo(session.order.length - 1));
  $("countSave").addEventListener("click", saveSession);
  $("countView").addEventListener("click", (event) => {
    if (!session) return;
    const key = event.target.closest("[data-count-key]");
    const jump = event.target.closest("[data-count-jump]");
    if (key) pressKey(key.dataset.countKey);
    else if (jump) goTo(session.order.indexOf(jump.dataset.countJump));
  });
  document.addEventListener("keydown", (event) => {
    if (!session) return;
    const reviewing = session.position >= session.order.length;
    if (/^[0-9]$/.test(event.key)) pressKey(event.key);
    else if (event.key === "Backspace") pressKey("back");
    else if (event.key === "Enter" && reviewing) saveSession();
    else if (event.key === "Enter" || event.key === "ArrowRight") goTo(session.position + 1);
    else if (event.key === "ArrowLeft") goTo(session.position - 1);
    else if (event.key === "Escape") closeCount();
    else return;
    event.preventDefault();
  });
}
