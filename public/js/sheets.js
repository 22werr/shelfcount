// Confirmation sheets: one element, one promise.
import { $ } from "./dom.js";

let finish = null;

function close(answer) {
  $("confirmSheet").classList.add("hidden");
  const resolve = finish;
  finish = null;
  if (resolve) resolve(answer);
}

export function confirmSheet({ title, message, action, danger = true }) {
  if (finish) close(false);
  $("confirmTitle").textContent = title;
  $("confirmMessage").textContent = message;
  $("confirmAccept").textContent = action;
  $("confirmAccept").classList.toggle("confirm-danger", danger);
  $("confirmSheet").classList.remove("hidden");
  $("confirmAccept").focus();
  return new Promise((resolve) => { finish = resolve; });
}

export function bindSheets() {
  $("confirmAccept").addEventListener("click", () => close(true));
  $("confirmCancel").addEventListener("click", () => close(false));
  document.querySelectorAll(".sheet-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (event) => {
      if (event.target !== backdrop) return;
      if (backdrop.id === "confirmSheet") close(false);
      else backdrop.classList.add("hidden");
    });
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (finish) close(false);
    else document.querySelectorAll(".sheet-backdrop").forEach((backdrop) => backdrop.classList.add("hidden"));
  });
}
