import { DEMO_MODE, REQUEST_TIMEOUT_MS } from "./config.js";
import { demoFetch } from "./demo/server.js";
import { app } from "./store.js";

const send = DEMO_MODE ? demoFetch : (path, options) => fetch(path, options);

let onSignedOut = () => {};

// Called once per lost session: expired token, password changed, account disabled.
export function whenSignedOut(callback) {
  onSignedOut = callback;
}

// A request with a time limit, so a server that never answers cannot block saving.
export async function api(path, { method = "GET", body } = {}) {
  const { token } = app;
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await send(path, {
      method,
      headers,
      cache: "no-store",
      signal: controller.signal,
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    if (response.status === 401 && token && token === app.token) onSignedOut();
    return response;
  } finally {
    clearTimeout(timer);
  }
}

// For actions with one clear outcome: returns the answer, or throws the message to show.
export async function call(path, options) {
  let response;
  try {
    response = await api(path, options);
  } catch {
    throw new Error("Could not connect to the server.");
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "The server could not complete this request.");
  return payload;
}
