// true:  the app runs entirely in the browser, with fictional data (GitHub Pages).
// false: the app talks to the Cloudflare Worker in /worker.
export const DEMO_MODE = true;

// Accounts of the public demo. A real installation creates its own users.
export const DEMO_PASSWORD = "demo1234";
export const DEMO_USERS = [
  { username: "admin", name: "Alex Admin", role: "admin" },
  { username: "editor", name: "Sam Stock", role: "editor" },
  { username: "viewer", name: "Vera Viewer", role: "viewer" }
];

export const APP_VERSION = "1.0.0";

export const AUTOSAVE_MS = 1000;
export const SYNC_INTERVAL_MS = 15000;
export const PING_INTERVAL_MS = 5000;
export const REQUEST_TIMEOUT_MS = 8000;
export const STALE_AFTER_MS = 20 * 60 * 1000;
