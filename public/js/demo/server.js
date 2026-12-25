// Stands in for the Cloudflare Worker: same service, data kept in this browser only.
import { APP_VERSION, DEMO_PASSWORD, DEMO_USERS } from "../config.js";
import { StockService, createUser } from "../shared/service.js";
import { createDemoState } from "./seed.js";

const STORAGE_PREFIX = "shelfcount-demo:";
const RESPONSE_DELAY_MS = 120;
// A demo left alone for a few days starts fresh, so its charts never end in a gap.
const EXPIRES_AFTER_MS = 3 * 24 * 60 * 60 * 1000;

const memory = new Map();

// Falls back to memory when localStorage is blocked; the demo then lasts until the page is closed.
const storage = {
  async get(key) {
    try {
      const saved = localStorage.getItem(STORAGE_PREFIX + key);
      if (saved !== null) return JSON.parse(saved);
    } catch { /* use memory */ }
    return memory.has(key) ? JSON.parse(memory.get(key)) : undefined;
  },
  async put(key, value) {
    const text = JSON.stringify(value);
    memory.set(key, text);
    try {
      localStorage.setItem(STORAGE_PREFIX + key, text);
    } catch { /* kept in memory */ }
  }
};

const service = new StockService(storage, {
  createState: createDemoState,
  firstUsers: () => Promise.all(DEMO_USERS.map((user) => createUser({ ...user, password: DEMO_PASSWORD }, Date.now())))
});

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

function respond({ status, body }) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

export function resetDemo() {
  memory.clear();
  try {
    Object.keys(localStorage)
      .filter((key) => key.startsWith(STORAGE_PREFIX))
      .forEach((key) => localStorage.removeItem(key));
  } catch { /* nothing stored */ }
}

async function refreshIfOld() {
  const state = await storage.get("state");
  const lastDay = state && Array.isArray(state.dailyHistory) && state.dailyHistory.at(-1);
  if (lastDay && Date.now() - lastDay.t > EXPIRES_AFTER_MS) await storage.put("state", createDemoState());
}

export async function demoFetch(path, options = {}) {
  await wait(RESPONSE_DELAY_MS);
  const method = options.method || "GET";
  const token = String((options.headers && options.headers.Authorization) || "").replace(/^Bearer /, "");
  if (path === "/api/ping") return respond({ status: 200, body: { ok: true, version: APP_VERSION } });
  await refreshIfOld();
  return respond(await service.handle({ method, path, token, body: options.body ? JSON.parse(options.body) : null }));
}
