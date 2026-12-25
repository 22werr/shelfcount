export const $ = (id) => document.getElementById(id);

const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" };

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ENTITIES[character]);
}

export function formatNumber(value) {
  return Number(value).toLocaleString("en-GB");
}

// "+12" or "−12", with a real minus sign.
export function formatChange(value) {
  return (value > 0 ? "+" : "−") + formatNumber(Math.abs(value));
}

export function plural(count, one, many = `${one}s`) {
  return `${count} ${count === 1 ? one : many}`;
}

export function formatDays(days) {
  if (days < 0.1) return "< 0.1";
  return days >= 100 ? String(Math.round(days)) : days.toFixed(1);
}

export function formatRate(rate) {
  return formatNumber(Math.round(rate * 10) / 10);
}

export function timeAgo(timestamp) {
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (seconds < 60) return `${seconds} sec ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  return `${plural(Math.floor(hours / 24), "day")} ago`;
}

export const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

export function isVisible(id) {
  return !$(id).classList.contains("hidden");
}
