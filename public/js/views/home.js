import { $, escapeHtml, formatChange, formatDays, formatNumber, plural, timeAgo } from "../dom.js";
import { STALE_AFTER_MS } from "../config.js";
import { prefs } from "../prefs.js";
import { totalOf } from "../shared/stock.js";
import { dailyTotals, productsByDaysLeft, salesSummary } from "../stats.js";
import { app, productById, productsIn, totalStock } from "../store.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const INTRO_MS = 1200;
const SPARK_HEIGHT = 48;

let introFrame = 0;

export function renderHomeDate() {
  const now = new Date();
  const weekday = now.toLocaleDateString("en-GB", { weekday: "long" });
  const date = now.toLocaleDateString("en-GB", { day: "numeric", month: "long" });
  $("homeDate").innerHTML = `<b>${weekday}</b> ${date}`;
  const hour = now.getHours();
  $("homeGreeting").textContent = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

export function renderHome({ intro = false } = {}) {
  renderHero();
  renderCategories();
  renderRunningOut();
  renderActivity();
  renderLastSaved();
  if (intro) countUp();
}

function renderHero() {
  if (!introFrame) $("homeTotal").textContent = formatNumber(totalStock());
  $("homeTotal").dataset.target = totalStock();
  const { products } = app.state;
  $("homeCategoryCount").textContent = plural(app.state.categories.length, "category", "categories");
  $("homeProductsCount").textContent = plural(products.length, "product");

  const { daysOfCover } = salesSummary();
  const totals = dailyTotals();
  const notes = [];
  if (daysOfCover !== null) notes.push(`≈ ${formatDays(daysOfCover)} days of cover`);
  if (totals.length >= 2) {
    const change = totals.at(-1).total - totals.at(-2).total;
    notes.push(change ? `${change > 0 ? "▲" : "▼"} ${formatNumber(Math.abs(change))} vs previous day` : "No change since yesterday");
  }
  $("homeInsights").textContent = notes.join("  ·  ");
  renderSpark(totals.slice(-7).map((point) => point.total));
}

function renderSpark(values) {
  const box = $("homeSpark");
  if (values.length < 2) {
    box.innerHTML = "";
    return;
  }
  const width = Math.max(200, box.clientWidth || 300);
  const low = Math.min(...values);
  const range = Math.max(...values) - low;
  const x = (index) => (2 + (index * (width - 8)) / (values.length - 1)).toFixed(1);
  const y = (value) => (range ? 6 + (SPARK_HEIGHT - 14) * (1 - (value - low) / range) : SPARK_HEIGHT / 2).toFixed(1);
  const line = values.map((value, index) => `${index ? "L" : "M"}${x(index)} ${y(value)}`).join(" ");
  const last = values.length - 1;
  box.innerHTML = `<svg viewBox="0 0 ${width} ${SPARK_HEIGHT}">
      <path d="${line} L${x(last)} ${SPARK_HEIGHT} L${x(0)} ${SPARK_HEIGHT} Z" fill="var(--accent)" fill-opacity=".1"/>
      <path d="${line}" fill="none" stroke="var(--accent)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="${x(last)}" cy="${y(values[last])}" r="3.6" fill="var(--accent)"/>
    </svg><small>Last ${values.length} days</small>`;
}

function renderCategories() {
  const total = totalStock();
  const groups = app.state.categories
    .map((category) => ({ ...category, name: escapeHtml(category.name), products: productsIn(category.id) }))
    .filter((group) => group.products.length)
    .map((group) => ({ ...group, units: totalOf(app.state.counts, group.products) }));
  const bar = groups.filter((group) => group.units)
    .map((group) => `<i class="cat-${group.color}" style="flex:${group.units} 1 0"></i>`).join("");
  $("homeCategories").innerHTML = `<div class="card-head"><h2>By category</h2><span class="muted">Tap to open</span></div>
    <div class="split-bar" aria-hidden="true">${bar}</div>
    ${groups.map((group) => `<button type="button" class="split-row cat-${group.color}" data-category="${group.id}" aria-label="Open ${group.name}">
      <i class="split-dot"></i>
      <span class="split-name"><b>${group.name}</b><small>${plural(group.products.length, "product")} · ${total ? Math.round((group.units / total) * 100) : 0}%</small></span>
      <strong data-target="${group.units}">${formatNumber(group.units)}</strong>
    </button>`).join("")}`;
}

function renderRunningOut() {
  const products = productsByDaysLeft();
  $("homeLowCount").textContent = products.filter((item) => item.days <= prefs.lowDays).length || "";
  $("homeRunningOut").innerHTML = products.slice(0, 3).map(({ name, days }) => {
    const level = days < 1 ? "red" : days <= prefs.lowDays ? "orange" : "green";
    const when = days < 1 ? "today" : new Date(Date.now() + days * DAY_MS)
      .toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
    const label = formatDays(days);
    const width = Math.max(4, Math.min(100, (days / 7) * 100)).toFixed(0);
    return `<div class="runout-row level-${level}">
      <strong>${escapeHtml(name)}</strong>
      <div class="meter" aria-hidden="true"><i style="width:${width}%"></i></div>
      <small><b>${label} ${label === "1.0" ? "day" : "days"}</b>${when}</small>
    </div>`;
  }).join("") || '<div class="all-good">Set the daily sales of a product to see what runs out first.</div>';
}

// The newest three updates: the edit on this device first, then the saved ones.
function renderActivity() {
  const { history, lastUpdatedAt, lastUpdatedBy, savedTotal } = app.state;
  const saves = history.filter((point) => point.t !== lastUpdatedAt).map(({ t, total, by }) => ({ t, total, by }));
  if (lastUpdatedAt) saves.push({ t: lastUpdatedAt, total: savedTotal === null ? totalStock() : savedTotal, by: lastUpdatedBy });
  saves.sort((a, b) => b.t - a.t);

  const rows = saves.slice(0, 3).map((item, index) => {
    const older = saves[index + 1];
    const when = new Date(item.t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    return activityRow({
      title: item.by ? `Stock saved by ${item.by}` : "Stock saved",
      note: `${timeAgo(item.t)} · ${when}`,
      value: item.total,
      change: older ? item.total - older.total : 0
    });
  });
  const local = app.lastLocalUpdate;
  if (local && app.dirtyCounts.has(local.product) && productById(local.product)) {
    rows.unshift(activityRow({ title: `${productById(local.product).name} changed`, note: `Not saved yet · ${timeAgo(local.t)}`, value: local.count, change: local.change }));
  }
  $("homeActivityCaption").textContent = rows.length ? plural(Math.min(3, rows.length), "update") : "";
  $("homeActivity").innerHTML = rows.slice(0, 3).join("") || '<div class="home-activity-empty">Saved updates will appear here.</div>';
}

function activityRow({ title, note, value, change }) {
  const kind = change > 0 ? "up" : change < 0 ? "down" : "flat";
  return `<div class="tl-row"><i class="tl-dot ${kind}" aria-hidden="true"></i>
    <span class="tl-copy"><strong>${escapeHtml(title)}</strong><small>${escapeHtml(note)}</small></span>
    <span class="tl-side"><b>${formatNumber(value)}<small>units</small></b>${change ? `<em class="${kind}">${formatChange(change)}</em>` : ""}</span>
  </div>`;
}

export function renderLastSaved() {
  const { lastUpdatedAt } = app.state;
  $("homeLastSaved").textContent = lastUpdatedAt ? `Saved ${timeAgo(lastUpdatedAt)}` : "Not saved yet";
  $("homeLastSaved").classList.toggle("stale", !lastUpdatedAt || Date.now() - lastUpdatedAt > STALE_AFTER_MS);
}

// Counts every figure on Home up from 0 together, once, when the first data arrives.
function countUp() {
  cancelAnimationFrame(introFrame);
  introFrame = 0;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const start = performance.now();
  const paint = (now) => {
    const progress = Math.min(1, (now - start) / INTRO_MS);
    const eased = 1 - (1 - progress) ** 3;
    document.querySelectorAll("#homeView [data-target]").forEach((element) => {
      element.textContent = formatNumber(Math.round(Number(element.dataset.target) * eased));
    });
    introFrame = progress < 1 ? requestAnimationFrame(paint) : 0;
  };
  introFrame = requestAnimationFrame(paint);
}
