// Who may do what. The server checks these rules; the interface only uses them to hide what is not allowed.

export const ROLES = {
  admin: {
    label: "Admin",
    description: "Everything, including users, products and bulk edit",
    permissions: ["editStock", "resetStock", "editSales", "bulkEdit", "manageProducts", "manageUsers"]
  },
  editor: {
    label: "Stock editor",
    description: "Can view and change stock",
    permissions: ["editStock"]
  },
  viewer: {
    label: "Viewer",
    description: "Can only view stock",
    permissions: []
  }
};

export const USERNAME = /^[a-z0-9][a-z0-9._-]{2,23}$/;
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 72;

export function isRole(role) {
  return Object.prototype.hasOwnProperty.call(ROLES, role);
}

export function can(role, permission) {
  return isRole(role) && ROLES[role].permissions.includes(permission);
}

// Every permission a stock update needs, based on the fields it contains.
export function permissionsForWrite(body) {
  const input = body && typeof body === "object" ? body : {};
  const needed = ["editStock"];
  if (input.dailySales !== undefined) needed.push("editSales");
  if (input.reset === true) needed.push("resetStock");
  return needed;
}

export function normalizeUsername(value) {
  return String(value || "").trim().toLowerCase();
}

export function passwordProblem(password) {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    return `Use a password with at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (password.length > MAX_PASSWORD_LENGTH) return `Use a password with at most ${MAX_PASSWORD_LENGTH} characters.`;
  return "";
}
