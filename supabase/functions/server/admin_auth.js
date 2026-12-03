export function normalizeAdminEmails(value = "") {
  return String(value)
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

function metadataContainsAdminFlag(metadata) {
  if (!metadata || typeof metadata !== "object") return false;

  const adminValues = [
    metadata.role,
    metadata.admin,
    metadata.is_admin,
    metadata.isAdmin,
    metadata.adminRole,
    metadata.app_role,
    metadata.user_role,
    metadata.access_level,
  ];

  return adminValues.some((value) => {
    if (typeof value === "boolean") return value === true;
    if (typeof value === "string") {
      const normalized = value.trim().toLowerCase();
      return ["admin", "superadmin", "owner", "staff"].includes(normalized);
    }
    if (typeof value === "number") return value === 1;
    return false;
  });
}

export function isAdminUser(user, adminEmails = []) {
  if (!user || typeof user !== "object") return false;
  if (!user.email) return false;
  if (!user.email_confirmed_at) return false;

  const normalizedEmail = user.email.trim().toLowerCase();
  const normalizedAllowlist = normalizeAdminEmails(Array.isArray(adminEmails) ? adminEmails.join(",") : adminEmails);

  if (normalizedAllowlist.length > 0 && normalizedAllowlist.includes(normalizedEmail)) {
    return true;
  }

  const metadataSources = [
    user.app_metadata,
    user.raw_app_meta_data,
  ];

  return metadataSources.some((metadata) => metadataContainsAdminFlag(metadata));
}

export const ADMIN_PERMISSIONS = [
  "orders.read",
  "orders.manage",
  "products.read",
  "products.manage",
  "content.manage",
  "analytics.read",
  "accounting.read",
  "accounting.manage",
  "team.manage",
];

export function permissionsForRole(role, customPermissions) {
  const presets = {
    employee: [],
    order_manager: ["orders.read", "orders.manage"],
    catalog_manager: ["products.read", "products.manage"],
    content_manager: ["content.manage"],
    analyst: ["orders.read", "products.read", "analytics.read"],
    custom: customPermissions,
  };
  const selected = Array.isArray(customPermissions) ? customPermissions : presets[role] ?? [];
  return [...new Set(selected.filter((permission) => permission !== "team.manage" && ADMIN_PERMISSIONS.includes(permission)))];
}

export function hasAdminPermission(teamMember, permission) {
  const permissions = Array.isArray(teamMember?.permissions) ? teamMember.permissions : undefined;
  const effective = new Set(permissionsForRole(teamMember?.role, permissions));
  if (effective.has(permission)) return true;
  if (permission === "orders.read" && effective.has("orders.manage")) return true;
  if (permission === "products.read" && effective.has("products.manage")) return true;
  if (permission === "accounting.read" && effective.has("accounting.manage")) return true;
  if (permission === "analytics.read" && (effective.has("accounting.read") || effective.has("accounting.manage"))) return true;
  return false;
}

export function isRevenueEligibleOrder(order) {
  return ["confirmed", "making", "ready", "completed"].includes(order?.status);
}

export function parseOrderAmount(value) {
  const raw = String(value ?? "").trim();
  if (raw.startsWith("-")) return 0;
  const digits = raw.replace(/\D/g, "");
  const amount = Number(digits);
  return Number.isSafeInteger(amount) ? amount : 0;
}

export function calculateProductSubtotal(items) {
  if (!Array.isArray(items)) return null;
  let subtotal = 0;
  for (const item of items) {
    const unitPrice = parseOrderAmount(item?.price);
    const quantity = Number(item?.quantity);
    const lineTotal = unitPrice * quantity;
    if (!unitPrice || !Number.isSafeInteger(quantity) || quantity < 1 || !Number.isSafeInteger(lineTotal) || !Number.isSafeInteger(subtotal + lineTotal)) {
      return null;
    }
    subtotal += lineTotal;
  }
  return subtotal;
}

export function calculateOrderTotals(items, finalTotal) {
  const productSubtotal = calculateProductSubtotal(items);
  const orderTotal = parseOrderAmount(finalTotal);
  if (productSubtotal === null || !Number.isSafeInteger(orderTotal)) return null;
  return {
    productSubtotal,
    orderTotal,
    orderAdjustment: orderTotal - productSubtotal,
  };
}

