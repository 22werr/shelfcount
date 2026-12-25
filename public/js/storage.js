// localStorage that never throws: it can be blocked or full, and the app must still work.
export function read(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function readJson(key) {
  try {
    return JSON.parse(read(key));
  } catch {
    return null;
  }
}

export function write(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch { /* not saved on this device */ }
}

export function remove(key) {
  try {
    localStorage.removeItem(key);
  } catch { /* nothing to remove */ }
}
