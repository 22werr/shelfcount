import { call } from "../api.js";
import { DEMO_MODE, DEMO_PASSWORD, DEMO_USERS } from "../config.js";
import { $ } from "../dom.js";
import { showFirstView, showView } from "../navigation.js";
import { render } from "../render.js";
import { ROLES } from "../shared/access.js";
import { setSession } from "../store.js";
import { loadState } from "../sync.js";

export function showLogin() {
  showView("login", { keepHistory: true });
  $("loginForm").reset();
  $("loginError").textContent = "";
  showPassword(false);
}

function showPassword(visible) {
  $("loginPassword").type = visible ? "text" : "password";
  $("loginReveal").setAttribute("aria-pressed", String(visible));
  $("loginReveal").setAttribute("aria-label", visible ? "Hide password" : "Show password");
}

async function signIn(username, password) {
  $("loginError").textContent = "";
  $("loginButton").disabled = true;
  try {
    const { token, user } = await call("/api/login", { method: "POST", body: { username, password } });
    setSession(token, user);
    $("loginForm").reset();
    showFirstView();
    render();
    loadState();
  } catch (error) {
    $("loginError").textContent = error.message;
    $("loginPassword").value = "";
  } finally {
    $("loginButton").disabled = false;
  }
}

export function bindLogin() {
  $("loginForm").addEventListener("submit", (event) => {
    event.preventDefault();
    signIn($("loginUsername").value, $("loginPassword").value);
  });
  $("loginReveal").addEventListener("click", () => {
    showPassword($("loginPassword").type === "password");
    $("loginPassword").focus();
  });

  if (!DEMO_MODE) return;
  $("demoLogin").classList.remove("hidden");
  $("demoUsers").innerHTML = DEMO_USERS.map(({ username, role }) => `<button type="button" class="demo-user" data-demo-user="${username}">
    <strong>${ROLES[role].label}</strong><small>${ROLES[role].description}</small></button>`).join("");
  $("demoUsers").addEventListener("click", (event) => {
    const button = event.target.closest("[data-demo-user]");
    if (button) signIn(button.dataset.demoUser, DEMO_PASSWORD);
  });
}
