import { $, escapeHtml, formatNumber, isVisible } from "../dom.js";
import { addMovements, movements } from "../movements.js";
import { prefs } from "../prefs.js";
import { dailyPoint, dayKey } from "../shared/stock.js";
import { app } from "../store.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const RANGES = {
  week: { days: 7, label: "Last 7 days", previous: "week" },
  month: { days: 30, label: "Last 30 days", previous: "month" },
  year: { days: 365, label: "Last 12 months", previous: "year" },
  all: { days: 0 }
};
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHLY_FROM_DAYS = 62;
const PAD = { left: 6, right: 40, top: 8, bottom: 20 };

let range = prefs.chart;
// "total" or a category id.
let metric = "total";

const known = (values) => values.filter((value) => value !== null);
const sum = (values) => values.reduce((total, value) => total + value, 0);
const monthOf = (day) => MONTHS[Number(day.slice(5, 7)) - 1];
const dateOf = (day) => Number(day.slice(8));

export function setChartRange(value) {
  range = value;
}

const metrics = () => [{ id: "total", name: "Total stock", short: "Total" }, ...app.state.categories.map(({ id, name }) => ({ id, name, short: name }))];

// A category added later has no value in older days.
function valueOf(point, id) {
  return id === "total" ? point.total : point.categories[id] ?? null;
}

// The selected metric for every day of the range and of the period before it, plus what was sold and received.
function readHistory() {
  const byDay = new Map(app.state.dailyHistory.map((point) => [point.day, point]));
  const today = Date.parse(dayKey(Date.now()));
  const first = app.state.dailyHistory.length ? Date.parse(app.state.dailyHistory[0].day) : today;
  const days = RANGES[range].days || Math.max(2, Math.round((today - first) / DAY_MS) + 1);
  const live = dailyPoint(app.state, app.state.counts, Date.now());
  if (app.loaded) byDay.set(live.day, live);
  const valueAt = (time, id) => {
    const point = byDay.get(dayKey(time));
    return point ? valueOf(point, id) : null;
  };
  const times = Array.from({ length: days }, (_, index) => today - (days - 1 - index) * DAY_MS);
  const movesOf = (id) => movements(times.map((time) => valueAt(time, id)), valueAt(times[0] - DAY_MS, id));
  return {
    days,
    live,
    labels: times.map(dayKey),
    current: times.map((time) => valueAt(time, metric)),
    previous: times.map((time) => (range === "all" ? null : valueAt(time - days * DAY_MS, metric))),
    moves: metric === "total" ? addMovements(app.state.categories.map(({ id }) => movesOf(id))) : movesOf(metric)
  };
}

function byMonth(labels, moves) {
  const months = new Map();
  labels.forEach((day, index) => {
    const month = day.slice(0, 7);
    if (!months.has(month)) months.set(month, { sold: null, received: null });
    if (moves[index].sold === null) return;
    const total = months.get(month);
    total.sold += moves[index].sold;
    total.received += moves[index].received;
  });
  return { labels: Array.from(months.keys(), (month) => `${month}-01`), moves: Array.from(months.values()) };
}

export function renderCharts() {
  if (!isVisible("chartView")) return;
  if (!metrics().some(({ id }) => id === metric)) metric = "total"; // the category was deleted
  const { days, labels, current, previous, live, moves } = readHistory();
  const monthly = days > MONTHLY_FROM_DAYS;
  const manyYears = labels[0].slice(0, 4) !== labels.at(-1).slice(0, 4);
  const formatDay = (day) => {
    if (monthly) return monthOf(day) + (manyYears ? ` ${day.slice(2, 4)}` : "");
    const showMonth = day === labels[0] || (days > 7 && dateOf(day) === 1);
    return dateOf(day) + (showMonth ? ` ${monthOf(day)}` : "");
  };

  const values = known(current);
  const hasPrevious = known(previous).length > 0;
  const period = RANGES[range].label || `Since ${dateOf(labels[0])} ${monthOf(labels[0])} ${labels[0].slice(0, 4)}`;
  $("chartTitle").textContent = metrics().find(({ id }) => id === metric).name;
  $("chartSubtitle").textContent = values.length
    ? `${period} · average ${formatNumber(Math.round(sum(values) / values.length))} units${hasPrevious ? ` · grey: previous ${RANGES[range].previous}` : ""}`
    : "No history yet";
  document.querySelectorAll("[data-chart-range]").forEach((option) => {
    option.setAttribute("aria-checked", String(option.dataset.chartRange === range));
  });
  $("chartSoldLabel").textContent = monthly ? "Sold per month" : "Sold per day";
  $("chartTiles").innerHTML = metrics().map(({ id, short }) => `<button type="button" class="chart-tile" data-chart-metric="${id}" aria-pressed="${id === metric}">
    <span>${escapeHtml(short)}</span><strong>${formatNumber(valueOf(live, id))}<small>units</small></strong></button>`).join("");

  drawLines($("chartLine"), current, hasPrevious ? previous : null, labels, formatDay);
  const bars = monthly ? byMonth(labels, moves) : { labels, moves };
  drawBars($("chartBars"), bars.moves, bars.labels, formatDay, monthly ? "" : "Today");
}

/* ---------- SVG ---------- */

function shortNumber(value) {
  const rounded = Math.round(value);
  if (rounded < 10000) return formatNumber(rounded);
  return `${(rounded / 1000).toFixed(rounded >= 100000 ? 0 : 1).replace(/\.0$/, "")}k`;
}

function plotArea(box) {
  const width = box.clientWidth;
  const height = box.clientHeight;
  return width && height
    ? { width, height, right: width - PAD.right, bottom: height - PAD.bottom, innerWidth: width - PAD.left - PAD.right, innerHeight: height - PAD.top - PAD.bottom }
    : null;
}

function showEmpty(box, message) {
  box.innerHTML = `<div class="chart-empty">${message}</div>`;
}

function horizontal(area, y, label, attributes) {
  return `<line ${attributes} x1="${PAD.left}" x2="${area.right}" y1="${y}" y2="${y}"/>
    <text class="cl" x="${area.right + 6}" y="${Number(y) + 3}">${label}</text>`;
}

// The first, middle and last day.
function dayLabels(labels, x, y, formatDay, lastText) {
  const last = labels.length - 1;
  return Array.from(new Set([0, Math.floor(last / 2), last])).map((index) => {
    const anchor = index === last ? "end" : index === 0 ? "start" : "middle";
    const text = index === last && lastText ? lastText : formatDay(labels[index]);
    return `<text class="cl${index === last ? " cl-b" : ""}" x="${x(index).toFixed(1)}" y="${y}" text-anchor="${anchor}">${escapeHtml(text)}</text>`;
  }).join("");
}

function drawLines(box, current, previous, labels, formatDay) {
  const area = plotArea(box);
  if (!area) return;
  const all = known(current.concat(previous || []));
  if (!all.length) {
    showEmpty(box, "Daily stock history will appear here as snapshots are collected.");
    return;
  }
  const margin = (Math.max(...all) - Math.min(...all) || 1) * 0.2;
  const low = Math.max(0, Math.min(...all) - margin);
  const high = Math.max(...all) + margin;
  const x = (index) => PAD.left + (index * area.innerWidth) / Math.max(1, current.length - 1);
  const y = (value) => (area.bottom - ((value - low) / (high - low)) * area.innerHeight).toFixed(1);
  const path = (values) => values
    .map((value, index) => (value === null ? "" : `${x(index).toFixed(1)} ${y(value)}`))
    .filter(Boolean)
    .map((point, index) => (index ? "L" : "M") + point)
    .join(" ");

  const grid = [0, 0.5, 1].map((step) => {
    const value = low + (high - low) * step;
    return horizontal(area, y(value), shortNumber(value), `class="${step ? "cg" : "cx"}"`);
  }).join("");
  const stroke = 'fill="none" stroke-linecap="round" stroke-linejoin="round"';
  const lastIndex = current.findLastIndex((value) => value !== null);
  const marker = lastIndex === -1 ? "" : `
    <line class="cg" x1="${x(lastIndex)}" x2="${x(lastIndex)}" y1="${y(current[lastIndex])}" y2="${area.bottom}"/>
    <circle cx="${x(lastIndex)}" cy="${y(current[lastIndex])}" r="4.5" fill="var(--bg)" stroke="var(--accent)" stroke-width="2.6"/>`;
  box.innerHTML = `<svg viewBox="0 0 ${area.width} ${area.height}" aria-hidden="true">${grid}
    ${previous ? `<path d="${path(previous)}" ${stroke} stroke="var(--muted)" stroke-opacity=".45" stroke-width="2.2"/>` : ""}
    <path d="${path(current)}" ${stroke} stroke="var(--accent)" stroke-width="2.8"/>${marker}
    ${dayLabels(labels, x, area.height - 4, formatDay, "Today")}</svg>`;
}

function drawBars(box, moves, labels, formatDay, lastText) {
  const area = plotArea(box);
  if (!area) return;
  const sold = known(moves.map((move) => move.sold));
  if (!sold.length) {
    showEmpty(box, "Daily sales appears once two days of history are saved.");
    return;
  }
  const highest = Math.max(1, ...sold, ...known(moves.map((move) => move.received)));
  const slot = area.innerWidth / moves.length;
  const barWidth = Math.max(1.5, Math.min(9, slot * 0.3));
  const x = (index) => PAD.left + slot * (index + 0.5);
  const heightOf = (value) => (value / (highest * 1.1)) * area.innerHeight;
  const y = (value) => (area.bottom - heightOf(value)).toFixed(1);
  const bar = (index, value, offset, attributes) => {
    if (!value) return "";
    const height = Math.max(2, heightOf(value));
    return `<rect x="${(x(index) + offset).toFixed(1)}" y="${(area.bottom - height).toFixed(1)}" width="${barWidth.toFixed(1)}" height="${height.toFixed(1)}" rx="${Math.min(barWidth / 2, height / 2).toFixed(1)}" ${attributes}><title>${escapeHtml(formatDay(labels[index]))}: ${formatNumber(Math.round(value))} units</title></rect>`;
  };
  const average = sum(sold) / sold.length;
  box.innerHTML = `<svg viewBox="0 0 ${area.width} ${area.height}" aria-hidden="true">
    ${horizontal(area, y(0), "0", 'class="cx"')}${horizontal(area, y(highest), shortNumber(highest), 'class="cg"')}
    ${moves.map((move, index) => bar(index, move.received, 1, 'fill="var(--muted)" fill-opacity=".45"') +
      bar(index, move.sold, -barWidth - 1, 'fill="var(--accent)"')).join("")}
    ${average ? horizontal(area, y(average), shortNumber(average), 'stroke="var(--accent)" stroke-width="1.4" stroke-dasharray="2 4"').replace('class="cl"', 'class="cl cl-a"') : ""}
    ${dayLabels(labels, x, area.height - 4, formatDay, lastText)}</svg>`;
}

export function bindCharts() {
  $("chartView").addEventListener("click", (event) => {
    const rangeButton = event.target.closest("[data-chart-range]");
    const metricButton = event.target.closest("[data-chart-metric]");
    if (rangeButton) range = rangeButton.dataset.chartRange;
    else if (metricButton) metric = metricButton.dataset.chartMetric;
    else return;
    renderCharts();
  });
  window.addEventListener("resize", renderCharts);
}
