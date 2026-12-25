// The whole back end, independent of where it runs. The Cloudflare Worker gives it Durable Object storage,
// the demo gives it localStorage. Both therefore follow exactly the same rules.
import {
  USERNAME, can, isRole, normalizeUsername, passwordProblem, permissionsForWrite
} from "./access.js";
import { hashPassword, hasValidSignature, randomHex, sign, verifyPassword } from "./crypto.js";
import { applyWrite, blankState, changeCatalog, normalizeState, stateForClient, updateHistory } from "./stock.js";

const STATE_KEY = "state";
const USERS_KEY = "users";
const SECRET_KEY = "session-secret";
const LOGIN_FAILS_KEY = "login-fails";

const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS_PER_ADDRESS = 5;
const MAX_FAILS_TOTAL = 30;
const MAX_USERS = 100;

// Checked when the username does not exist, so a wrong name takes as long as a wrong password.
const NO_USER = { salt: "00".repeat(16), iterations: 100000, hash: "00".repeat(32) };

const ok = (body, status = 200) => ({ status, body });
const fail = (status, error) => ({ status, body: { error } });
const forbidden = () => fail(403, "Your account is not allowed to do this.");

// What other people may know about an account: never the password hash.
function publicUser(user) {
  return {
    id: user.id, username: user.username, name: user.name, role: user.role,
    active: user.active, createdAt: user.createdAt, lastLoginAt: user.lastLoginAt
  };
}

function cleanName(value, fallback) {
  return String(value || "").trim().replace(/\s+/g, " ").slice(0, 40) || fallback;
}

export async function createUser({ username, name, password, role }, now) {
  return {
    id: randomHex(8),
    username,
    name: cleanName(name, username),
    role,
    active: true,
    password: await hashPassword(password),
    sessionVersion: 1,
    createdAt: now,
    lastLoginAt: null
  };
}

export class StockService {
  // storage: { get(key), put(key, value) }. createState and firstUsers fill an empty storage.
  constructor(storage, { createState = blankState, firstUsers = async () => [] } = {}) {
    this.storage = storage;
    this.createState = createState;
    this.firstUsers = firstUsers;
  }

  async loadState() {
    const stored = await this.storage.get(STATE_KEY);
    return normalizeState(stored || this.createState());
  }

  async saveState(state) {
    await this.storage.put(STATE_KEY, state);
    return state;
  }

  async loadUsers() {
    const stored = await this.storage.get(USERS_KEY);
    if (Array.isArray(stored) && stored.length) return stored;
    const users = await this.firstUsers();
    if (users.length) await this.storage.put(USERS_KEY, users);
    return users;
  }

  async secret() {
    let secret = await this.storage.get(SECRET_KEY);
    if (!secret) {
      secret = randomHex(32);
      await this.storage.put(SECRET_KEY, secret);
    }
    return secret;
  }

  async issueToken(user, now) {
    const message = `${now + TOKEN_TTL_MS}.${user.id}.${user.sessionVersion}`;
    return `${message}.${await sign(await this.secret(), message)}`;
  }

  // Returns the account behind a token, or null. A new sessionVersion ends every older session at once.
  async authenticate(token, now = Date.now()) {
    const parts = String(token || "").split(".");
    if (parts.length !== 4 || !(Number(parts[0]) > now)) return null;
    if (!await hasValidSignature(await this.secret(), parts.slice(0, 3).join("."), parts[3])) return null;
    const user = (await this.loadUsers()).find((item) => item.id === parts[1]);
    return user && user.active && String(user.sessionVersion) === parts[2] ? user : null;
  }

  async handle({ method, path, token, body, address = "local", now = Date.now() }) {
    if (path === "/api/login" && method === "POST") return this.login(body, address, now);

    const user = await this.authenticate(token, now);
    if (!user) return fail(401, "Please sign in again.");

    if (path === "/api/state" && method === "GET") return this.readState(user, now);
    if (path === "/api/state" && method === "PUT") return this.writeState(user, body, now);
    if (path === "/api/password" && method === "POST") return this.changeOwnPassword(user, body, now);
    if (path === "/api/sessions/revoke" && method === "POST") return this.revokeOtherSessions(user, now);
    if (path === "/api/catalog" && method === "POST") return this.updateCatalog(user, body, now);

    const userId = /^\/api\/users(?:\/([a-f0-9]+))?$/.exec(path);
    if (userId) {
      if (!can(user.role, "manageUsers")) return forbidden();
      if (method === "GET" && !userId[1]) return ok({ users: (await this.loadUsers()).map(publicUser) });
      if (method === "POST" && !userId[1]) return this.addUser(body, now);
      if (method === "PATCH" && userId[1]) return this.updateUser(user, userId[1], body);
      if (method === "DELETE" && userId[1]) return this.deleteUser(user, userId[1]);
    }
    return fail(404, "Not found.");
  }

  /* ---------- Sign in ---------- */

  async recentFails(now) {
    const fails = await this.storage.get(LOGIN_FAILS_KEY) || [];
    return fails.filter((entry) => entry.t > now - LOGIN_WINDOW_MS);
  }

  // Limits failures per address and overall, so many addresses cannot guess a password together either.
  async login(body, address, now) {
    const fails = await this.recentFails(now);
    if (fails.filter((entry) => entry.address === address).length >= MAX_FAILS_PER_ADDRESS || fails.length >= MAX_FAILS_TOTAL) {
      return fail(429, "Too many attempts. Try again in 15 minutes.");
    }
    const username = normalizeUsername(body && body.username);
    const password = String((body && body.password) || "").slice(0, 200);
    const found = (await this.loadUsers()).find((item) => item.username === username);
    const correct = await verifyPassword(password, found ? found.password : NO_USER);

    if (!found || !correct || !found.active) {
      await this.storage.put(LOGIN_FAILS_KEY, [...await this.recentFails(now), { address, t: now }]);
      return fail(401, "Incorrect username or password.");
    }
    await this.storage.put(LOGIN_FAILS_KEY, (await this.recentFails(now)).filter((entry) => entry.address !== address));

    // Read again: the account may have changed while the password was being checked.
    const users = await this.loadUsers();
    const user = users.find((item) => item.id === found.id);
    if (!user || !user.active) return fail(401, "Incorrect username or password.");
    user.lastLoginAt = now;
    await this.storage.put(USERS_KEY, users);
    return ok({ token: await this.issueToken(user, now), user: publicUser(user) });
  }

  async changeOwnPassword(user, body, now) {
    const problem = passwordProblem(body && body.newPassword);
    if (problem) return fail(400, problem);
    if (!await verifyPassword(String((body && body.currentPassword) || ""), user.password)) {
      return fail(403, "The current password is not correct.");
    }
    const password = await hashPassword(body.newPassword);
    return this.renewSession(user.id, now, { password });
  }

  async revokeOtherSessions(user, now) {
    return this.renewSession(user.id, now, {});
  }

  // Ends every session of this account and signs the current device back in.
  async renewSession(id, now, changes) {
    const users = await this.loadUsers();
    const user = users.find((item) => item.id === id);
    if (!user) return fail(401, "Please sign in again.");
    Object.assign(user, changes, { sessionVersion: user.sessionVersion + 1 });
    await this.storage.put(USERS_KEY, users);
    return ok({ token: await this.issueToken(user, now) });
  }

  /* ---------- Stock ---------- */

  clientState(state, user) {
    return Object.assign(stateForClient(state), { user: publicUser(user) });
  }

  async readState(user, now) {
    const state = await this.loadState();
    if (updateHistory(state, now)) await this.saveState(state);
    return ok(this.clientState(state, user));
  }

  async writeState(user, body, now) {
    if (!body || typeof body !== "object") return fail(400, "Invalid request.");
    if (!permissionsForWrite(body).every((permission) => can(user.role, permission))) return forbidden();
    const next = await this.saveState(applyWrite(await this.loadState(), body, now, user.name));
    return ok(this.clientState(next, user));
  }

  async updateCatalog(user, body, now) {
    if (!can(user.role, "manageProducts")) return forbidden();
    const result = changeCatalog(await this.loadState(), body, now);
    if (result.error) return fail(result.status, result.error);
    return ok(this.clientState(await this.saveState(result.state), user));
  }

  /* ---------- Users (admin only) ---------- */

  async addUser(body, now) {
    const input = body || {};
    const username = normalizeUsername(input.username);
    if (!USERNAME.test(username)) {
      return fail(400, "Use 3 to 24 lowercase letters, numbers, dots, dashes or underscores for the username.");
    }
    if (!isRole(input.role)) return fail(400, "Choose a role.");
    const problem = passwordProblem(input.password);
    if (problem) return fail(400, problem);

    const user = await createUser({ username, name: input.name, password: input.password, role: input.role }, now);
    const users = await this.loadUsers();
    if (users.length >= MAX_USERS) return fail(400, "The user list is full.");
    if (users.some((item) => item.username === username)) return fail(409, "That username already exists.");
    users.push(user);
    await this.storage.put(USERS_KEY, users);
    return ok({ users: users.map(publicUser) }, 201);
  }

  async updateUser(admin, id, body) {
    const input = body || {};
    const changes = {};
    if (input.role !== undefined) {
      if (!isRole(input.role)) return fail(400, "Choose a role.");
      changes.role = input.role;
    }
    if (input.active !== undefined) changes.active = input.active === true;
    if (input.password !== undefined) {
      const problem = passwordProblem(input.password);
      if (problem) return fail(400, problem);
      changes.password = await hashPassword(input.password);
    }
    const users = await this.loadUsers();
    const user = users.find((item) => item.id === id);
    if (!user) return fail(404, "User not found.");
    if (id === admin.id) return fail(400, "You cannot change your own account here. Use Settings to change your password.");
    if (input.name !== undefined) changes.name = cleanName(input.name, user.username);
    const endsSessions = changes.password || changes.active === false;
    Object.assign(user, changes);
    if (endsSessions) user.sessionVersion += 1;
    await this.storage.put(USERS_KEY, users);
    return ok({ users: users.map(publicUser) });
  }

  // Admins cannot change or delete their own account here, so at least one admin always remains.
  async deleteUser(admin, id) {
    if (id === admin.id) return fail(400, "You cannot delete your own account.");
    const users = await this.loadUsers();
    if (!users.some((item) => item.id === id)) return fail(404, "User not found.");
    const remaining = users.filter((item) => item.id !== id);
    await this.storage.put(USERS_KEY, remaining);
    return ok({ users: remaining.map(publicUser) });
  }
}
