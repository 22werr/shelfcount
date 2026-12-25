// Admin: who can sign in and what they may do.
import { call } from "../api.js";
import { $, escapeHtml, timeAgo } from "../dom.js";
import { ROLES } from "../shared/access.js";
import { confirmSheet } from "../sheets.js";
import { app } from "../store.js";

let users = [];

const roleOptions = (selected) => Object.entries(ROLES)
  .map(([role, { label }]) => `<option value="${role}"${role === selected ? " selected" : ""}>${label}</option>`).join("");

function renderUsers() {
  $("userCount").textContent = users.length;
  $("userList").innerHTML = users.map((user) => {
    const self = app.user && user.id === app.user.id;
    const name = escapeHtml(user.name);
    const lastLogin = user.lastLoginAt ? `Last sign-in ${timeAgo(user.lastLoginAt)}` : "Never signed in";
    return `<article class="user-row${user.active ? "" : " is-inactive"}" data-user="${user.id}">
      <div class="user-main">
        <span class="user-copy"><strong>${name}${self ? " (you)" : ""}</strong><small>${escapeHtml(user.username)} · ${user.active ? lastLogin : "Access turned off"}</small></span>
        <select class="field" data-user-role aria-label="Role of ${name}"${self ? " disabled" : ""}>${roleOptions(user.role)}</select>
      </div>
      ${self ? "" : `<div class="user-actions">
        <button class="btn btn-small" type="button" data-user-action="password">New password</button>
        <button class="btn btn-small" type="button" data-user-action="toggle">${user.active ? "Turn off access" : "Turn on access"}</button>
        <button class="btn btn-small btn-small-danger" type="button" data-user-action="delete">Delete</button>
      </div>
      <form class="user-password hidden"><input class="field" type="password" autocomplete="new-password" placeholder="New password for ${name}" aria-label="New password for ${name}">
        <button class="btn btn-small" type="submit">Save</button></form>`}
    </article>`;
  }).join("");
}

// Runs one change, shows what happened and always redraws from the server's answer.
async function request(path, options, done) {
  const status = $("userStatus");
  status.textContent = "Saving…";
  try {
    users = (await call(path, options)).users;
    status.textContent = done;
    return true;
  } catch (error) {
    status.textContent = error.message;
    return false;
  } finally {
    renderUsers();
  }
}

export function loadUsers() {
  $("userStatus").textContent = "";
  request("/api/users", {}, "");
}

const update = (user, body, done) => request(`/api/users/${user.id}`, { method: "PATCH", body }, done);

async function runAction(action, user, row) {
  if (action === "password") {
    row.querySelector(".user-password").classList.toggle("hidden");
    row.querySelector(".user-password input").focus();
  } else if (action === "toggle") {
    await update(user, { active: !user.active }, user.active ? `${user.name} can no longer sign in.` : `${user.name} can sign in again.`);
  } else if (action === "delete") {
    const confirmed = await confirmSheet({ title: `Delete ${user.name}?`, message: "The account is removed and signed out on every device.", action: "Delete" });
    if (confirmed) await request(`/api/users/${user.id}`, { method: "DELETE" }, `${user.name} was deleted.`);
  }
}

export function bindUsers() {
  $("newUserRole").innerHTML = roleOptions("editor");
  const explainRole = () => { $("newUserRoleNote").textContent = `${ROLES[$("newUserRole").value].description}.`; };
  $("newUserRole").addEventListener("change", explainRole);
  explainRole();

  $("newUserForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const body = { name: $("newUserName").value, username: $("newUserUsername").value, password: $("newUserPassword").value, role: $("newUserRole").value };
    if (!await request("/api/users", { method: "POST", body }, `${body.name.trim() || body.username} was added.`)) return;
    event.target.reset();
    $("newUserRole").value = "editor";
    explainRole();
  });

  const userOf = (element) => {
    const row = element.closest("[data-user]");
    return { row, user: row && users.find((item) => item.id === row.dataset.user) };
  };
  $("userList").addEventListener("click", (event) => {
    const button = event.target.closest("[data-user-action]");
    if (!button) return;
    const { row, user } = userOf(button);
    runAction(button.dataset.userAction, user, row);
  });
  $("userList").addEventListener("change", (event) => {
    if (!event.target.matches("[data-user-role]")) return;
    const { user } = userOf(event.target);
    const role = event.target.value;
    update(user, { role }, `${user.name} is now: ${ROLES[role].label}.`);
  });
  $("userList").addEventListener("submit", (event) => {
    event.preventDefault();
    const { user } = userOf(event.target);
    update(user, { password: event.target.querySelector("input").value }, `Password changed. ${user.name} was signed out everywhere.`);
  });
}
