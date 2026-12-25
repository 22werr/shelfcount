import { call } from "../api.js";
import { APP_VERSION, DEMO_MODE } from "../config.js";
import { resetDemo } from "../demo/server.js";
import { $, wait } from "../dom.js";
import { applyPrefs, loadTheme, prefs, setPref, setTheme } from "../prefs.js";
import { render } from "../render.js";
import { confirmSheet } from "../sheets.js";
import { clearSession, resetProductOrder, setSession } from "../store.js";
import { saveNow } from "../sync.js";
import { setChartRange } from "./charts.js";

async function changePassword(event) {
  event.preventDefault();
  const status = $("passwordStatus");
  const newPassword = $("newPassword").value;
  if (newPassword !== $("repeatPassword").value) {
    status.textContent = "The new passwords do not match.";
    return;
  }
  try {
    const { token } = await call("/api/password", { method: "POST", body: { currentPassword: $("currentPassword").value, newPassword } });
    setSession(token);
    $("passwordForm").reset();
    status.textContent = "Password changed. Your other devices were signed out.";
  } catch (error) {
    status.textContent = error.message;
  }
}

async function signOutOtherDevices() {
  const confirmed = await confirmSheet({
    title: "Sign out your other devices?",
    message: "They must sign in again with your password. This device stays signed in.",
    action: "Sign out"
  });
  if (!confirmed) return;
  try {
    const { token } = await call("/api/sessions/revoke", { method: "POST" });
    setSession(token);
    $("revokeStatus").textContent = "Your other devices were signed out.";
  } catch (error) {
    $("revokeStatus").textContent = error.message;
  }
}

async function signOut() {
  await saveNow();
  $("settingsView").classList.add("signing-out");
  await wait(520);
  clearSession();
  window.location.replace(window.location.pathname);
}

export function bindSettings() {
  loadTheme();
  applyPrefs();
  $("appVersion").textContent = `v${APP_VERSION}`;
  $("appServer").textContent = DEMO_MODE ? "Demo, in this browser" : "Cloudflare Workers";
  document.querySelectorAll("[data-demo-only]").forEach((element) => element.classList.toggle("hidden", !DEMO_MODE));

  $("settingsView").addEventListener("click", (event) => {
    const theme = event.target.closest("[data-theme-choice]");
    if (theme) setTheme(theme.dataset.themeChoice);
    const option = event.target.closest("[data-pref] [data-value]");
    if (!option) return;
    const { pref } = option.closest("[data-pref]").dataset;
    setPref(pref, typeof prefs[pref] === "number" ? Number(option.dataset.value) : option.dataset.value);
    if (pref === "chart") setChartRange(option.dataset.value);
    render();
  });
  $("compactToggle").addEventListener("click", () => setPref("compact", !prefs.compact));
  $("productReorderToggle").addEventListener("click", () => {
    setPref("reorder", !prefs.reorder);
    render();
  });
  $("resetProductOrderButton").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    resetProductOrder();
    render();
    button.textContent = "Done";
    await wait(1400);
    button.textContent = "Reset";
  });
  $("passwordForm").addEventListener("submit", changePassword);
  $("revokeSessionsButton").addEventListener("click", signOutOtherDevices);
  $("logoutButton").addEventListener("click", signOut);
  $("resetDemoButton").addEventListener("click", async () => {
    const confirmed = await confirmSheet({
      title: "Start the demo again?", message: "Stock, users and passwords go back to the sample data in this browser.", action: "Start again"
    });
    if (!confirmed) return;
    clearSession();
    resetDemo();
    window.location.replace(window.location.pathname);
  });
}
