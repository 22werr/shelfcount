import { $ } from "./dom.js";

let hideTimer = 0;

export function showToast(text, { button = false, duration = 0 } = {}) {
  clearTimeout(hideTimer);
  $("toastText").textContent = text;
  $("toastButton").classList.toggle("hidden", !button);
  $("toast").classList.add("show");
  if (duration) hideTimer = setTimeout(hideToast, duration);
}

export function hideToast() {
  clearTimeout(hideTimer);
  $("toast").classList.remove("show");
}
