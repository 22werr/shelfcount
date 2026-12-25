// Password hashing and signed tokens, using Web Crypto (available in browsers, Workers and Node).
const encoder = new TextEncoder();
const PBKDF2_ITERATIONS = 100000;

function toHex(buffer) {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function fromHex(hex) {
  return Uint8Array.from(hex.match(/../g) || [], (pair) => parseInt(pair, 16));
}

export function randomHex(bytes) {
  return toHex(crypto.getRandomValues(new Uint8Array(bytes)));
}

// Takes the same time wherever the first difference is.
function sameText(a, b) {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index++) difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return difference === 0;
}

async function derive(password, salt, iterations) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  return toHex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: fromHex(salt), iterations }, key, 256));
}

export async function hashPassword(password) {
  const salt = randomHex(16);
  return { salt, iterations: PBKDF2_ITERATIONS, hash: await derive(password, salt, PBKDF2_ITERATIONS) };
}

export async function verifyPassword(password, stored) {
  return sameText(await derive(password, stored.salt, stored.iterations), stored.hash);
}

export async function sign(secret, message) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toHex(await crypto.subtle.sign("HMAC", key, encoder.encode(message)));
}

export async function hasValidSignature(secret, message, signature) {
  return sameText(await sign(secret, message), signature);
}
