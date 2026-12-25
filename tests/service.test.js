import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { StockService, createUser } from "../public/js/shared/service.js";

const PASSWORD = "correct-horse";
let service;
let tokens;

function memoryStorage() {
  const values = new Map();
  return {
    get: async (key) => (values.has(key) ? structuredClone(values.get(key)) : undefined),
    put: async (key, value) => { values.set(key, structuredClone(value)); }
  };
}

const send = (method, path, token, body, address = "test") => service.handle({ method, path, token, body, address });
const signIn = async (username, password = PASSWORD, address = "test") => (await send("POST", "/api/login", "", { username, password }, address));

beforeEach(async () => {
  service = new StockService(memoryStorage(), {
    firstUsers: () => Promise.all(["admin", "editor", "viewer"].map((role) => createUser({ username: role, name: role, password: PASSWORD, role }, 0)))
  });
  tokens = {};
  for (const role of ["admin", "editor", "viewer"]) tokens[role] = (await signIn(role)).body.token;
});

test("nothing is readable without a valid session", async () => {
  assert.equal((await send("GET", "/api/state", "")).status, 401);
  assert.equal((await send("GET", "/api/state", `${tokens.viewer.slice(0, -1)}x`)).status, 401);
  const [, ...rest] = tokens.viewer.split(".");
  assert.equal((await send("GET", "/api/state", [Date.now() * 2, ...rest].join("."))).status, 401);
});

test("a viewer reads the stock but cannot change anything", async () => {
  assert.equal((await send("GET", "/api/state", tokens.viewer)).status, 200);
  assert.equal((await send("PUT", "/api/state", tokens.viewer, { counts: { croissant: 5 } })).status, 403);
  assert.equal((await send("PUT", "/api/state", tokens.viewer, {})).status, 403);
  assert.equal((await send("GET", "/api/state", tokens.admin)).body.counts.croissant, 0);
});

test("an editor changes stock, but not daily use, products, users or the whole stock at once", async () => {
  const saved = await send("PUT", "/api/state", tokens.editor, { counts: { croissant: 5 } });
  assert.deepEqual([saved.status, saved.body.counts.croissant, saved.body.lastUpdatedBy], [200, 5, "editor"]);
  assert.equal((await send("PUT", "/api/state", tokens.editor, { dailySales: { croissant: 5 } })).status, 403);
  assert.equal((await send("PUT", "/api/state", tokens.editor, { counts: { croissant: 0 }, reset: true })).status, 403);
  assert.equal((await send("POST", "/api/catalog", tokens.editor, { action: "add-product", name: "Oat milk", category: "dairy" })).status, 403);
  assert.equal((await send("GET", "/api/users", tokens.editor)).status, 403);
  assert.equal((await send("POST", "/api/users", tokens.editor, { username: "intruder", password: PASSWORD, role: "admin" })).status, 403);
});

test("an admin changes stock and daily use for many products in one save", async () => {
  const { status, body } = await send("PUT", "/api/state", tokens.admin, { counts: { croissant: 5, "apples-1-kg": 8 }, dailySales: { croissant: 2, "apples-1-kg": 4 } });
  assert.equal(status, 200);
  assert.deepEqual([body.counts.croissant, body.counts["apples-1-kg"], body.dailySales.croissant, body.dailySales["apples-1-kg"]], [5, 8, 2, 4]);
});

test("an admin adds categories and products", async () => {
  await send("POST", "/api/catalog", tokens.admin, { action: "add-category", name: "Frozen" });
  const { status, body } = await send("POST", "/api/catalog", tokens.admin, { action: "add-product", name: "Peas 400 g", category: "frozen" });
  assert.equal(status, 200);
  assert.deepEqual(body.products.at(-1), { id: "peas-400-g", name: "Peas 400 g", category: "frozen" });
  assert.equal(body.counts["peas-400-g"], 0);
});

test("users are added with a valid name, role and password, and hashes never leave the server", async () => {
  const add = (body) => send("POST", "/api/users", tokens.admin, { username: "maya", name: "Maya", password: PASSWORD, role: "viewer", ...body });
  assert.equal((await add({ username: "a b" })).status, 400);
  assert.equal((await add({ password: "short" })).status, 400);
  assert.equal((await add({ role: "owner" })).status, 400);
  const added = await add();
  assert.equal(added.status, 201);
  assert.equal((await add()).status, 409);
  assert.doesNotMatch(JSON.stringify(added.body), /hash|salt|sessionVersion/);
  assert.equal((await signIn("MAYA")).status, 200);
});

test("a new role applies to sessions that are already open", async () => {
  const { users } = (await send("GET", "/api/users", tokens.admin)).body;
  const editor = users.find((user) => user.username === "editor");
  await send("PATCH", `/api/users/${editor.id}`, tokens.admin, { role: "viewer" });
  assert.equal((await send("PUT", "/api/state", tokens.editor, { counts: { croissant: 5 } })).status, 403);
});

test("turning off, deleting or giving a new password signs a user out", async () => {
  const { users } = (await send("GET", "/api/users", tokens.admin)).body;
  const id = (username) => users.find((user) => user.username === username).id;
  await send("PATCH", `/api/users/${id("editor")}`, tokens.admin, { active: false });
  assert.equal((await send("GET", "/api/state", tokens.editor)).status, 401);
  assert.equal((await signIn("editor")).status, 401);
  await send("PATCH", `/api/users/${id("editor")}`, tokens.admin, { active: true, password: "another-password" });
  assert.equal((await send("GET", "/api/state", tokens.editor)).status, 401);
  assert.equal((await signIn("editor", "another-password")).status, 200);
  await send("DELETE", `/api/users/${id("viewer")}`, tokens.admin);
  assert.equal((await send("GET", "/api/state", tokens.viewer)).status, 401);
});

test("an admin cannot lock themselves out", async () => {
  const { users } = (await send("GET", "/api/users", tokens.admin)).body;
  const { id } = users.find((user) => user.username === "admin");
  assert.equal((await send("PATCH", `/api/users/${id}`, tokens.admin, { role: "viewer" })).status, 400);
  assert.equal((await send("DELETE", `/api/users/${id}`, tokens.admin)).status, 400);
});

test("changing the password needs the current one and ends other sessions", async () => {
  const other = (await signIn("editor")).body.token;
  assert.equal((await send("POST", "/api/password", tokens.editor, { currentPassword: "wrong", newPassword: "new-password-1" })).status, 403);
  const changed = await send("POST", "/api/password", tokens.editor, { currentPassword: PASSWORD, newPassword: "new-password-1" });
  assert.equal(changed.status, 200);
  assert.equal((await send("GET", "/api/state", other)).status, 401);
  assert.equal((await send("GET", "/api/state", changed.body.token)).status, 200);
});

test("five wrong passwords block that address, not the others", async () => {
  for (let attempt = 0; attempt < 5; attempt++) assert.equal((await signIn("admin", "wrong", "attacker")).status, 401);
  assert.equal((await signIn("admin", PASSWORD, "attacker")).status, 429);
  assert.equal((await signIn("admin", PASSWORD, "office")).status, 200);
});
