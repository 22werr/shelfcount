// Cloudflare Worker: serves the API. The files in /public are served by Workers static assets.
import { StockStore } from "./stock-store.js";
import { APP_VERSION } from "../public/js/config.js";

export { StockStore };

const BACKUP_TTL_SECONDS = 35 * 24 * 60 * 60;
const MAX_BODY_BYTES = 256 * 1024;

function json(body, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" }
  });
}

// One Durable Object holds the stock and the users, so changes from all devices are applied one at a time.
function stockStore(env) {
  return env.STOCK_STORE.get(env.STOCK_STORE.idFromName("main"));
}

async function route(request, env) {
  const path = new URL(request.url).pathname;
  const { method } = request;
  if (path === "/api/ping") return json({ ok: true, version: APP_VERSION });

  let body = null;
  if (method !== "GET" && method !== "DELETE") {
    if (Number(request.headers.get("Content-Length")) > MAX_BODY_BYTES) return json({ error: "The request is too large." }, 413);
    const text = await request.text();
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      return json({ error: "Invalid request." }, 400);
    }
  }
  const token = (request.headers.get("Authorization") || "").replace(/^Bearer /, "");

  const address = request.headers.get("CF-Connecting-IP") || "unknown";
  const result = await stockStore(env).handle({ method, path, token, body, address });
  return json(result.body, result.status);
}

export default {
  async fetch(request, env) {
    try {
      return await route(request, env);
    } catch (error) {
      console.error("Request failed:", String((error && error.message) || error).slice(0, 180));
      return json({ error: "The server could not complete this request." }, 500);
    }
  },

  // Every day: one copy of the stock (never the users), kept 35 days, so a bad reset can be undone.
  async scheduled(event, env) {
    const state = await stockStore(env).backup();
    const day = new Date(event.scheduledTime).toISOString().slice(0, 10);
    await env.BACKUPS.put(`backup:${day}`, JSON.stringify(state), { expirationTtl: BACKUP_TTL_SECONDS });
  }
};
