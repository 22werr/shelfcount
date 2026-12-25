// Display preferences, saved on this device.
import { $ } from "./dom.js";
import { read, readJson, write } from "./storage.js";

const PREFS_KEY = "shelfcount-prefs-v1";
const THEME_KEY = "shelfcount-theme-v1";

const CHOICES = {
  start: ["home", "stock", "sales", "charts"],
  chart: ["week", "month", "year", "all"],
  step: [1, 5, 10],
  lowDays: [1.5, 2.5, 4, 7]
};

export const prefs = { start: "home", chart: "month", step: 1, lowDays: 2.5, compact: false, reorder: false };

const saved = readJson(PREFS_KEY) || {};
Object.keys(CHOICES).forEach((key) => {
  if (CHOICES[key].includes(saved[key])) prefs[key] = saved[key];
});
prefs.compact = saved.compact === true;
prefs.reorder = saved.reorder === true;

export function setPref(key, value) {
  prefs[key] = value;
  write(PREFS_KEY, JSON.stringify(prefs));
  applyPrefs();
}

export function applyPrefs() {
  document.documentElement.classList.toggle("compact-stock", prefs.compact);
  $("compactToggle").setAttribute("aria-checked", String(prefs.compact));
  $("productReorderToggle").setAttribute("aria-checked", String(prefs.reorder));
  document.querySelectorAll("[data-pref]").forEach((group) => {
    const current = String(prefs[group.dataset.pref]);
    group.querySelectorAll("[data-value]").forEach((option) => {
      option.setAttribute("aria-checked", String(option.dataset.value === current));
    });
  });
  $("legendMid").innerHTML = `<i class="dot dot-orange"></i>1–${prefs.lowDays} days`;
  $("legendHigh").innerHTML = `<i class="dot dot-green"></i>&gt; ${prefs.lowDays} days`;
}

// "white" or "black". index.html applies the saved theme before the first paint.
export function applyTheme(theme) {
  const name = theme === "white" ? "white" : "black";
  document.documentElement.dataset.theme = name;
  document.querySelector('meta[name="theme-color"]').content = name === "white" ? "#f9f9f9" : "#000000";
  document.querySelectorAll("[data-theme-choice]").forEach((option) => {
    option.setAttribute("aria-checked", String(option.dataset.themeChoice === name));
  });
}

export function setTheme(theme) {
  write(THEME_KEY, theme);
  applyTheme(theme);
}

export function loadTheme() {
  applyTheme(read(THEME_KEY));
}
