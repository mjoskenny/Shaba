import { Hono } from "npm:hono";
import { cors } from "npm:hono/cors";
import { logger } from "npm:hono/logger";
import { createClient } from "jsr:@supabase/supabase-js@2.49.8";
import * as kv from "./kv_store.tsx";
import { detectMediaUpload } from "./media_validation.js";
import { createAllowedOrigins, isAllowedOrigin } from "./cors_policy.js";
import { ADMIN_PERMISSIONS, calculateOrderTotals, calculateProductSubtotal, hasAdminPermission, isAdminUser, isRevenueEligibleOrder, normalizeAdminEmails, parseOrderAmount, permissionsForRole } from "./admin_auth.js";
const app = new Hono();
const prefix = "";
const nowIso = () => new Date().toISOString();

async function reconcileOrderTotals() {
  return kv.getByPrefix("order:");
}

async function auditAdminAction(c: any, action: string, resource: string, resourceId: string, summary: string) {
  const user = await requireAdmin(c);
  const id = crypto.randomUUID();
  await kv.set(`activity:${id}`, { id, actorId: user?.id ?? "", actorEmail: user?.email ?? "", action, resource, resourceId, summary, createdAt: nowIso() });
}

async function createInAppNotification(title: string, body: string, category: string, permissions: string[]) {
  const id = crypto.randomUUID();
  await kv.set(`notification:${id}`, { id, title, body, category, permissions, readBy: [], createdAt: nowIso() });
  void sendPushNotification(title, permissions);
}
const allowedOrigins = createAllowedOrigins(Deno.env.get("ALLOWED_ORIGINS") ?? "");
const rateLimitWindowMs = 60_000;
const rateLimitMaxRequests = 60;
const clientRequestTimestamps = new Map<string, number[]>();

function getClientIp(c: any) {
  const forwarded = c.req.header("x-forwarded-for") ?? c.req.header("cf-connecting-ip") ?? c.req.header("x-real-ip") ?? "";
  const primary = forwarded.split(",")[0]?.trim();
  return primary || "unknown";
}

function pushConfig() {
  return {
    publicKey: Deno.env.get("VAPID_PUBLIC_KEY")?.trim() ?? "",
    privateKey: Deno.env.get("VAPID_PRIVATE_KEY")?.trim() ?? "",
    subject: Deno.env.get("VAPID_SUBJECT")?.trim() || "mailto:admin@shabacrafts.store",
  };
}

const defaultCommissionBif = 8000;

async function getPayrollSettings() {
  const stored = await kv.get("settings:payroll");
  const rate = Number(stored?.defaultCommissionBif);
  return { defaultCommissionBif: Number.isSafeInteger(rate) && rate >= 0 ? rate : defaultCommissionBif };
}

async function snapshotOrderCommission(order: any, existing?: any) {
  const email = typeof order.assignedEmployee === "string" ? order.assignedEmployee.trim().toLowerCase() : "";
  if (!email) return { ...order, assignedEmployee: "", commissionRateBif: undefined, commissionUnitRateBif: undefined, commissionPieces: undefined, commissionEarnedAt: undefined };

  const member = await kv.get(`team:${email}`);
  if (!member || member.status === "revoked") return null;

  const sameAssignee = existing?.assignedEmployee === email;
  const pieces = Array.isArray(order.items) ? order.items.reduce((sum: number, item: any) => sum + (Number.isSafeInteger(item?.quantity) && item.quantity > 0 ? item.quantity : 0), 0) : 0;
  const payroll = await getPayrollSettings();
  const memberRate = Number(member.commissionRateBif);
  const unitRate = Number.isSafeInteger(memberRate) && memberRate >= 0 ? memberRate : payroll.defaultCommissionBif;
  const total = unitRate * pieces;
  if (!Number.isSafeInteger(total)) return null;

  if (!isRevenueEligibleOrder(order)) {
    return {
      ...order,
      assignedEmployee: email,
      commissionRateBif: total,
      commissionUnitRateBif: unitRate,
      commissionPieces: pieces,
      ...(sameAssignee && existing?.commissionEarnedAt ? { commissionEarnedAt: existing.commissionEarnedAt } : {}),
    };
  }

  return {
    ...order,
    assignedEmployee: email,
    commissionRateBif: total,
    commissionUnitRateBif: unitRate,
    commissionPieces: pieces,
    commissionEarnedAt: sameAssignee && isRevenueEligibleOrder(existing) && existing?.commissionEarnedAt ? existing.commissionEarnedAt : new Date().toISOString(),
  };
}

async function backfillEligibleCommissions() {
  const allOrders = await kv.getByPrefix("order:");
  let updated = false;
  for (const existing of allOrders as any[]) {
    if (!existing.assignedEmployee || !isRevenueEligibleOrder(existing)) continue;
    const order = await snapshotOrderCommission(existing, existing);
    if (order && (order.commissionRateBif !== existing.commissionRateBif || order.commissionUnitRateBif !== existing.commissionUnitRateBif || order.commissionPieces !== existing.commissionPieces)) {
      await kv.set(`order:${existing.id}`, order);
      updated = true;
    }
  }
  return updated;
}

async function pushSubscriptionKey(endpoint: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
  return `push:${Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

async function sendPushNotification(title: string, permissions: string[]) {
  const { publicKey, privateKey, subject } = pushConfig();
  if (!publicKey || !privateKey) return;
  const subscriptions = await kv.getByPrefix("push:");
  const recipients = [];
  for (const entry of subscriptions as any[]) {
    if (entry.owner) {
      recipients.push(entry);
      continue;
    }
    const currentMember = entry.email ? await kv.get(`team:${entry.email}`) : null;
    if (currentMember?.status !== "revoked" && currentMember && permissions.some((permission) => hasAdminPermission(currentMember, permission))) recipients.push(entry);
  }
  if (!recipients.length) return;
  try {
    const webPush = (await import("npm:web-push@3.6.7")).default;
    webPush.setVapidDetails(subject, publicKey, privateKey);
    await Promise.allSettled(recipients.map(async (entry: any) => {
      try {
        await webPush.sendNotification(entry.subscription, JSON.stringify({ title, body: "There's new store activity. Open SHABA admin to review the details.", tag: `shaba-${Date.now()}`, url: "/admin" }));
      } catch (error) {
        const statusCode = Number((error as { statusCode?: number }).statusCode);
        if (statusCode === 404 || statusCode === 410) await kv.del(entry.key);
        else console.log("Web push delivery failed", statusCode || error);
      }
    }));
  } catch (error) {
    console.log("Web push is not available", error);
  }
}

function applyRateLimit(c: any) {
  const ip = getClientIp(c);
  const now = Date.now();
  const windowValues = clientRequestTimestamps.get(ip) ?? [];
  const recent = windowValues.filter((timestamp) => now - timestamp < rateLimitWindowMs);
  if (recent.length >= rateLimitMaxRequests) {
    clientRequestTimestamps.set(ip, recent);
    return false;
  }
  recent.push(now);
  clientRequestTimestamps.set(ip, recent);
  return true;
}

// Enable logger
app.use('*', logger(console.log));

app.use('*', async (c, next) => {
  c.header("Cache-Control", "no-store");
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
  c.header("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
  c.header("Cross-Origin-Opener-Policy", "same-origin");
  c.header("Cross-Origin-Resource-Policy", "same-origin");
  c.header("Strict-Transport-Security", "max-age=31536000; includeSubDomains");

  const pathname = new URL(c.req.url).pathname;
  const routeIsRateLimited = pathname.includes("/analytics/events") || pathname.includes("/orders") || pathname.includes("/admin/upload") || pathname.includes("/admin/login");
  if (routeIsRateLimited && !applyRateLimit(c)) {
    return c.json({ error: "Too many requests. Please try again in a minute." }, 429);
  }

  await next();
});

// Enable CORS for browser requests from trusted origins only
app.use(
  "/*",
  cors({
    origin: (origin) => {
      return isAllowedOrigin(origin, allowedOrigins) ? origin : "";
    },
    allowHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    exposeHeaders: ["Content-Length"],
    maxAge: 600,
  }),
);

// Health check endpoint
app.get(`${prefix}/health`, (c) => {
  return c.json({ status: "ok" });
});

function isPlaceholderImageUrl(value: unknown): boolean {
  return typeof value === "string" && /images\.unsplash\.com|source\.unsplash\.com|placeholder/i.test(value.trim());
}

function sanitizeSiteMediaItems(value: unknown): any[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item) => {
    if (!item || typeof item !== "object") return false;
    const candidate = item as Record<string, unknown>;
    const image = typeof candidate.image === "string" ? candidate.image.trim() : "";
    const video = typeof candidate.video === "string" ? candidate.video.trim() : "";
    const hasSafeImage = image.length > 0 && !isPlaceholderImageUrl(image);
    const hasVideo = video.length > 0 && candidate.mediaType === "video";
    return typeof candidate.section === "string" && (hasSafeImage || hasVideo || candidate.section === "feature-intro" || candidate.section === "feature-note");
  });
}

function sanitizeStoryContent(value: unknown): Record<string, string> | null {
  if (!value || typeof value !== "object") return null;
  const story = value as Record<string, unknown>;
  if (typeof story.image !== "string" || !story.image.trim() || isPlaceholderImageUrl(story.image)) {
    return null;
  }
  return Object.fromEntries(Object.entries(story).map(([key, entry]) => [key, typeof entry === "string" ? entry : ""])) as Record<string, string>;
}

function normalizedSizes(value: unknown): string[] {
  const entries = Array.isArray(value) ? value : typeof value === "string" ? [value] : [];
  const sizes = entries
    .filter((size): size is string => typeof size === "string")
    .flatMap((size) => size.split(",").map((part) => part.trim()).filter(Boolean))
    .flatMap((size) => /^\d+(?:\s+\d+)+$/.test(size) ? size.split(/\s+/) : [size]);
  return sizes.length ? [...new Set(sizes)] : ["One size"];
}

async function ensureCatalog() {
  return kv.getByPrefix("product:");
}

async function ensureCategories() {
  const existing = await kv.getByPrefix("category:");
  if (existing.length) return existing;
  const catalog = await ensureCatalog();
  const names = [...new Set(catalog.map((product) => product.category).filter(Boolean))];
  const categories = names.map((name) => ({
    slug: name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
    name,
  }));
  await kv.mset(categories.map(({ slug }) => `category:${slug}`), categories);
  return categories;
}

async function ensureJournals() {
  const existing = await kv.getByPrefix("journal:");
  if (existing.length) return existing.filter((journal) => !isPlaceholderImageUrl(journal.image));
  return [];
}

async function requireAdmin(c: any, permission?: string | string[]) {
  const authorization = c.req.header("Authorization") ?? "";
  const token = authorization.replace(/^Bearer\s+/i, "");
  if (!token) return null;

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !anonKey) return null;

  const client = createClient(supabaseUrl, anonKey);
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) return null;
  if (!data.user.email_confirmed_at) return null;

  const adminEmails = normalizeAdminEmails(Deno.env.get("ADMIN_EMAILS") ?? "");
  if (isAdminUser(data.user, adminEmails)) return data.user;

  const email = data.user.email.trim().toLowerCase();
  const teamMember = await kv.get(`team:${email}`);
  if (!teamMember || teamMember.status === "revoked") return null;
  const required = Array.isArray(permission) ? permission : permission ? [permission] : [];
  return !required.length || required.some((item) => hasAdminPermission(teamMember, item)) ? data.user : null;
}

async function hasOwnerAccess(c: any) {
  const authorization = c.req.header("Authorization") ?? "";
  const token = authorization.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !anonKey) return null;
  const client = createClient(supabaseUrl, anonKey);
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user?.email_confirmed_at) return null;
  const adminEmails = normalizeAdminEmails(Deno.env.get("ADMIN_EMAILS") ?? "");
  return isAdminUser(data.user, adminEmails) ? data.user : null;
}

app.get(`${prefix}/products`, async (c) => {
  try {
    const products = await ensureCatalog();
    return c.json(products.filter((product) => product.published !== false));
  } catch (error) {
    console.log("Catalog load error", error);
    return c.json({ error: "Unable to load products" }, 500);
  }
});

app.get(`${prefix}/products/:slug`, async (c) => {
  try {
    const product = await kv.get(`product:${c.req.param("slug")}`);
    return product && product.published !== false
      ? c.json(product)
      : c.json({ error: "Product not found" }, 404);
  } catch (error) {
    console.log("Product load error", error);
    return c.json({ error: "Unable to load product" }, 500);
  }
});

app.get(`${prefix}/journals`, async (c) => {
  try {
    const journals = await ensureJournals();
    return c.json(journals.filter((journal) => journal.published !== false));
  } catch (error) {
    console.log("Journal load error", error);
    return c.json({ error: "Unable to load journal" }, 500);
  }
});

app.get(`${prefix}/journals/:slug`, async (c) => {
  const journal = await kv.get(`journal:${c.req.param("slug")}`);
  return journal && journal.published !== false
    ? c.json(journal)
    : c.json({ error: "Journal not found" }, 404);
});

app.get(`${prefix}/site-content`, async (c) => {
  try {
    const stored = await kv.get("site-content:media");
    return c.json(sanitizeSiteMediaItems(stored));
  } catch (error) {
    console.log("Site content load error", error);
    return c.json({ error: "Unable to load site content" }, 500);
  }
});

app.get(`${prefix}/story-content`, async (c) => {
  try {
    const stored = await kv.get("site-content:story");
    return c.json(sanitizeStoryContent(stored));
  } catch (error) {
    console.log("Story content load error", error);
    return c.json({ error: "Unable to load story content" }, 500);
  }
});

app.post(`${prefix}/analytics/events`, async (c) => {
  try {
    const input = await c.req.json();
    const allowedEvents = ["page_view", "click", "product_view", "add_to_cart", "checkout_start"];
    const visitorId = typeof input.visitorId === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.visitorId)
      ? input.visitorId
      : null;
    const path = typeof input.path === "string" ? input.path.split(/[?#]/, 1)[0].slice(0, 200) : "";
    if (!visitorId || !allowedEvents.includes(input.event) || !path.startsWith("/") || path.startsWith("/admin")) {
      return c.json({ error: "Invalid analytics event" }, 400);
    }

    const database = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { error } = await database.from("store_analytics_events").insert({
      visitor_id: visitorId,
      event_type: input.event,
      path,
      target: typeof input.target === "string" ? input.target.replace(/[\r\n]/g, " ").slice(0, 160) : null,
      product_slug: typeof input.productSlug === "string" ? input.productSlug.slice(0, 120) : null,
    });
    if (error) throw error;
    return c.json({ recorded: true }, 201);
  } catch (error) {
    console.log("Analytics event error", error);
    return c.json({ error: "Unable to record analytics" }, 500);
  }
});

app.post(`${prefix}/orders`, async (c) => {
  let stage = "read request";
  try {
    const input = await c.req.json();
    stage = "validate order";
    if (!Array.isArray(input.items) || !input.items.length || input.items.some((item: any) =>
      !item || typeof item.slug !== "string" || typeof item.name !== "string" ||
      !Number.isSafeInteger(item.quantity) || item.quantity < 1 || typeof item.size !== "string"
    )) {
      return c.json({ error: "An order requires valid items" }, 400);
    }
    const customer = input.customer;
    if (!customer || typeof customer.name !== "string" || !customer.name.trim() ||
      typeof customer.phone !== "string" || !customer.phone.trim() ||
      typeof customer.fulfillment !== "string"
    ) return c.json({ error: "Name, phone, and fulfillment are required" }, 400);

    const name = customer.name.trim();
    const phone = customer.phone.trim();
    const fulfillmentInput = customer.fulfillment.trim();
    const fulfillment = /^pickup/i.test(fulfillmentInput)
      ? "pickup"
      : /^delivery/i.test(fulfillmentInput)
        ? "delivery"
        : "";
    if (!fulfillment) {
      return c.json({ error: "Fulfillment method is invalid" }, 400);
    }

    const items = [];
    let totalValue = 0;
    for (const item of input.items) {
      stage = "load product";
      const product = await kv.get(`product:${item.slug}`);
      if (!product || product.published === false) {
        return c.json({ error: `Product ${item.slug} is no longer available` }, 400);
      }
      const unitPrice = Number(String(product.price).replace(/[^\d]/g, ""));
      if (!Number.isSafeInteger(unitPrice) || unitPrice <= 0) {
        return c.json({ error: `Product ${item.slug} has an invalid price` }, 400);
      }
      const availableSizes = normalizedSizes(product.sizes);
      if (!availableSizes.includes(item.size)) {
        return c.json({ error: `Size ${item.size} is not available for ${product.name}` }, 400);
      }
      const lineTotal = unitPrice * item.quantity;
      if (!Number.isSafeInteger(lineTotal) || !Number.isSafeInteger(totalValue + lineTotal)) {
        return c.json({ error: "Order total is outside the supported range" }, 400);
      }
      totalValue += lineTotal;
      items.push({
        slug: product.slug,
        name: product.name,
        quantity: item.quantity,
        size: item.size,
        price: product.price,
        lineTotal,
        image: product.image,
      });
    }

    const id = crypto.randomUUID();
    stage = "save order";
    const order = {
      id,
      items,
      total: `${new Intl.NumberFormat("en-US").format(totalValue)} BIF`,
      productSubtotal: totalValue,
      advancePaid: 0,
      customer: {
        name,
        phone,
        fulfillment: fulfillment.toLowerCase() === "pickup" ? "Pickup" : "Delivery",
        area: typeof customer.area === "string" ? customer.area.trim().slice(0, 120) : "",
        note: typeof customer.note === "string" ? customer.note.trim().slice(0, 500) : "",
      },
      status: "new",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await kv.set(`order:${id}`, order);
    await createInAppNotification("New SHABA order", `${name} placed an order for ${order.total}.`, "orders", ["orders.read", "orders.manage"]);
    return c.json(order, 201);
  } catch (error) {
    console.log("Order create error at", stage, error);
    return c.json({ error: "Unable to create order" }, 500);
  }
});

app.post(`${prefix}/measurement-appointments`, async (c) => {
  try {
    const input = await c.req.json();
    const name = typeof input.name === "string" ? input.name.trim().slice(0, 120) : "";
    const phone = typeof input.phone === "string" ? input.phone.trim().slice(0, 40) : "";
    const email = typeof input.email === "string" ? input.email.trim().slice(0, 160) : "";
    const preferredDate = typeof input.preferredDate === "string" ? input.preferredDate : "";
    const preferredTime = typeof input.preferredTime === "string" ? input.preferredTime : "";
    const service = typeof input.service === "string" ? input.service.trim().slice(0, 100) : "";
    if (!name || !phone || !service || !/^\d{4}-\d{2}-\d{2}$/.test(preferredDate) || !/^\d{2}:\d{2}$/.test(preferredTime)) {
      return c.json({ error: "Name, phone, service, and a valid preferred date and time are required" }, 400);
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return c.json({ error: "Email address is invalid" }, 400);
    const appointment = { id: crypto.randomUUID(), name, phone, email, preferredDate, preferredTime, service, productSlug: typeof input.productSlug === "string" ? input.productSlug.trim().slice(0, 120) : "", productName: typeof input.productName === "string" ? input.productName.trim().slice(0, 160) : "", notes: typeof input.notes === "string" ? input.notes.trim().slice(0, 500) : "", status: "new", createdAt: nowIso() };
    await kv.set(`measurement-appointment:${appointment.id}`, appointment);
    await createInAppNotification("New measurement appointment", `${name} requested ${service} on ${preferredDate}.`, "orders", ["orders.read", "orders.manage"]);
    return c.json(appointment, 201);
  } catch (error) {
    console.log("Measurement appointment create error", error);
    return c.json({ error: "Unable to save measurement appointment" }, 500);
  }
});

app.get(`${prefix}/admin/measurement-appointments`, async (c) => {
  if (!(await requireAdmin(c, "orders.read"))) return c.json({ error: "Authentication required" }, 401);
  const appointments = await kv.getByPrefix("measurement-appointment:");
  return c.json(appointments.sort((a: any, b: any) => b.createdAt.localeCompare(a.createdAt)));
});

app.put(`${prefix}/admin/measurement-appointments/:id`, async (c) => {
  if (!(await requireAdmin(c, "orders.manage"))) return c.json({ error: "Appointment management access required" }, 403);
  const id = c.req.param("id");
  const appointment = await kv.get(`measurement-appointment:${id}`);
  if (!appointment) return c.json({ error: "Appointment not found" }, 404);
  const input = await c.req.json();
  if (!["new", "confirmed", "completed", "cancelled"].includes(input.status)) return c.json({ error: "Appointment status is invalid" }, 400);
  const updated = { ...appointment, status: input.status, updatedAt: nowIso() };
  await kv.set(`measurement-appointment:${id}`, updated);
  await auditAdminAction(c, "updated", "measurement-appointment", id, `Updated measurement appointment ${id} to ${input.status}.`);
  return c.json(updated);
});

app.get(`${prefix}/admin/orders`, async (c) => {
  if (!(await requireAdmin(c, "orders.read"))) return c.json({ error: "Authentication required" }, 401);
  try { await backfillEligibleCommissions(); return c.json(await reconcileOrderTotals()); } catch (error) { console.log("Order load error", error); return c.json({ error: "Unable to load orders" }, 500); }
});

app.post(`${prefix}/admin/orders`, async (c) => {
  if (!(await requireAdmin(c, "orders.manage"))) return c.json({ error: "Order management access required" }, 403);
  try {
    const input = await c.req.json();
    if (!Array.isArray(input.items) || !input.items.length || typeof input.total !== "string") return c.json({ error: "Valid order details are required" }, 400);
    const totalValue = parseOrderAmount(input.total);
    const advancePaid = input.advancePaid ?? 0;
    if (!Number.isSafeInteger(advancePaid) || advancePaid < 0 || !Number.isSafeInteger(totalValue)) return c.json({ error: "Advance paid must be a non-negative whole amount in BIF" }, 400);
    const id = crypto.randomUUID(); const now = nowIso();
    const order = await snapshotOrderCommission({ ...input, advancePaid: Math.min(totalValue, advancePaid), id, source: input.source ?? "custom", status: input.status ?? "new", createdAt: input.createdAt ?? now, updatedAt: now });
    if (!order) return c.json({ error: "Assigned employee is not active" }, 400);
    await kv.set(`order:${id}`, order);
    await auditAdminAction(c, "created", "order", id, `Created order ${id}.`);
    await createInAppNotification("Order created", `Order ${id.slice(0, 8)} was added to the dashboard.`, "orders", ["orders.read", "orders.manage"]);
    return c.json(order, 201);
  } catch (error) { console.log("Admin order create error", error); return c.json({ error: "Unable to create order" }, 500); }
});

app.put(`${prefix}/admin/orders/:id`, async (c) => {
  if (!(await requireAdmin(c, "orders.manage"))) return c.json({ error: "Order management access required" }, 403);
  try {
    const id = c.req.param("id"); const existing = await kv.get(`order:${id}`);
    if (!existing) return c.json({ error: "Order not found" }, 404);
    const input = await c.req.json();
    const merged = { ...existing, ...input, id, updatedAt: nowIso() };
    const totalValue = parseOrderAmount(merged.total);
    const advancePaid = input.advancePaid === undefined ? existing.advancePaid ?? 0 : input.advancePaid;
    if (!Number.isSafeInteger(advancePaid) || advancePaid < 0 || !Number.isSafeInteger(totalValue)) return c.json({ error: "Advance paid must be a non-negative whole amount in BIF" }, 400);
    const order = await snapshotOrderCommission({ ...merged, advancePaid: Math.min(totalValue, advancePaid) }, existing);
    if (!order) return c.json({ error: "Assigned employee is not active" }, 400);
    await kv.set(`order:${id}`, order);
    await auditAdminAction(c, "updated", "order", id, `Updated order ${id}.`);
    return c.json(order);
  } catch (error) { console.log("Admin order update error", error); return c.json({ error: "Unable to update order" }, 500); }
});

app.delete(`${prefix}/admin/orders/:id`, async (c) => {
  if (!(await requireAdmin(c, "orders.manage"))) return c.json({ error: "Order management access required" }, 403);
  const id = c.req.param("id"); await kv.del(`order:${id}`); await auditAdminAction(c, "deleted", "order", id, `Deleted order ${id}.`); return c.json({ success: true });
});

app.post(`${prefix}/admin/products`, async (c) => {
  if (!(await requireAdmin(c, "products.manage"))) return c.json({ error: "Product management access required" }, 403);
  try { const product = await c.req.json(); if (!product.slug || !product.name || !product.category) return c.json({ error: "Product name, slug, and category are required" }, 400); const normalized = { ...product, slug: String(product.slug).trim().toLowerCase(), sizes: normalizedSizes(product.sizes), updatedAt: nowIso() }; await kv.set(`product:${normalized.slug}`, normalized); await auditAdminAction(c, "created", "product", normalized.slug, `Created product ${normalized.name}.`); return c.json(normalized, 201); }
  catch (error) { console.log("Product save error", error); return c.json({ error: "Unable to save product" }, 500); }
});

app.put(`${prefix}/admin/products/:slug`, async (c) => {
  if (!(await requireAdmin(c, "products.manage"))) return c.json({ error: "Product management access required" }, 403);
  try { const slug = c.req.param("slug"); const current = await kv.get(`product:${slug}`); if (!current) return c.json({ error: "Product not found" }, 404); const product = await c.req.json(); const normalized = { ...current, ...product, slug: String(product.slug || slug).trim().toLowerCase(), sizes: normalizedSizes(product.sizes), updatedAt: nowIso() }; await kv.set(`product:${normalized.slug}`, normalized); if (slug !== normalized.slug) await kv.del(`product:${slug}`); await auditAdminAction(c, "updated", "product", normalized.slug, `Updated product ${normalized.name}.`); return c.json(normalized); }
  catch (error) { console.log("Product update error", error); return c.json({ error: "Unable to update product" }, 500); }
});

app.delete(`${prefix}/admin/products/:slug`, async (c) => {
  if (!(await requireAdmin(c, "products.manage"))) return c.json({ error: "Product management access required" }, 403);
  const slug = c.req.param("slug"); await kv.del(`product:${slug}`); await auditAdminAction(c, "deleted", "product", slug, `Deleted product ${slug}.`); return c.json({ success: true });
});

app.post(`${prefix}/admin/categories`, async (c) => {
  if (!(await requireAdmin(c, "products.manage"))) return c.json({ error: "Product management access required" }, 403);
  const input = await c.req.json(); const name = typeof input.name === "string" ? input.name.trim() : ""; const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (!name || !slug) return c.json({ error: "A valid category name is required" }, 400);
  const category = { name, slug }; await kv.set(`category:${slug}`, category); await auditAdminAction(c, "created", "category", slug, `Created category ${name}.`); return c.json(category, 201);
});

app.delete(`${prefix}/admin/categories/:slug`, async (c) => {
  if (!(await requireAdmin(c, "products.manage"))) return c.json({ error: "Product management access required" }, 403);
  const slug = c.req.param("slug"); await kv.del(`category:${slug}`); await auditAdminAction(c, "deleted", "category", slug, `Deleted category ${slug}.`); return c.json({ success: true });
});
app.get(`${prefix}/admin/products`, async (c) => {
  if (!(await requireAdmin(c, "products.read"))) return c.json({ error: "Authentication required" }, 401);
  return c.json(await ensureCatalog());
});

app.get(`${prefix}/admin/categories`, async (c) => {
  if (!(await requireAdmin(c, "products.read"))) return c.json({ error: "Authentication required" }, 401);
  try {
    return c.json(await ensureCategories());
  } catch (error) {
    console.log("Category load error", error);
    return c.json({ error: "Unable to load categories" }, 500);
  }
});

app.get(`${prefix}/admin/site-content`, async (c) => {
  if (!(await requireAdmin(c, "content.manage"))) return c.json({ error: "Authentication required" }, 401);
  try {
    const stored = await kv.get("site-content:media");
    return c.json(sanitizeSiteMediaItems(stored));
  } catch (error) {
    console.log("Admin site content load error", error);
    return c.json({ error: "Unable to load site content" }, 500);
  }
});

app.put(`${prefix}/admin/site-content`, async (c) => {
  if (!(await requireAdmin(c, "content.manage"))) return c.json({ error: "Authentication required" }, 401);
  try {
    const input = await c.req.json();
    const sanitizedItems = sanitizeSiteMediaItems(input.items);
    if (!Array.isArray(input.items) || input.items.length > 100 || sanitizedItems.length !== input.items.length || input.items.some((item: any) =>
      !item || typeof item.id !== "string" || typeof item.section !== "string" ||
      (typeof item.image !== "string" || !item.image.trim()) && !(item.mediaType === "video" && typeof item.video === "string" && item.video.trim()) && item.section !== "feature-intro" && item.section !== "feature-note" ||
      !["hero", "audience-women", "audience-men", "feature-main", "feature-secondary", "campaign", "wardrobe-ready", "wardrobe-fitting", "feature-intro", "feature-note"].includes(item.section)
    )) return c.json({ error: "A valid list of site media items is required" }, 400);
    await kv.set("site-content:media", sanitizedItems);
    await auditAdminAction(c, "published", "homepage", "site-media", `Published ${sanitizedItems.length} homepage placements.`);
    await createInAppNotification("Homepage content published", "Homepage placements were updated on the storefront.", "content", ["content.manage"]);
    return c.json(sanitizedItems);
  } catch (error) {
    console.log("Admin site content save error", error);
    return c.json({ error: "Unable to save site content" }, 500);
  }
});

app.get(`${prefix}/admin/story-content`, async (c) => {
  if (!(await requireAdmin(c, "content.manage"))) return c.json({ error: "Authentication required" }, 401);
  try {
    const stored = await kv.get("site-content:story");
    return c.json(sanitizeStoryContent(stored));
  } catch (error) {
    console.log("Admin story content load error", error);
    return c.json({ error: "Unable to load story content" }, 500);
  }
});

app.put(`${prefix}/admin/story-content`, async (c) => {
  if (!(await requireAdmin(c, "content.manage"))) return c.json({ error: "Authentication required" }, 401);
  try {
    const content = await c.req.json();
    const sanitized = sanitizeStoryContent(content);
    const requiredFields = ["eyebrow", "title", "intro", "image", "secondaryTitle", "secondaryCopy", "secondaryCopyTwo", "valuesTitle", "futureTitle", "futureCopy"];
    if (!sanitized || requiredFields.some((field) => typeof sanitized[field] !== "string")) {
      return c.json({ error: "Complete story content is required" }, 400);
    }
    await kv.set("site-content:story", sanitized);
    await auditAdminAction(c, "published", "story", "brand-story", "Published brand story content.");
    await createInAppNotification("Brand story published", "The SHABA story page content was updated.", "content", ["content.manage"]);
    return c.json(sanitized);
  } catch (error) {
    console.log("Admin story content save error", error);
    return c.json({ error: "Unable to save story content" }, 500);
  }
});

app.get(`${prefix}/admin/insights`, async (c) => {
  if (!(await requireAdmin(c, "analytics.read"))) return c.json({ error: "Authentication required" }, 401);
  try {
    const requestedDays = Number(c.req.query("days") ?? 30);
    const days = [7, 30, 90].includes(requestedDays) ? requestedDays : 30;
    const start = new Date();
    start.setUTCHours(0, 0, 0, 0);
    start.setUTCDate(start.getUTCDate() - days + 1);

    const database = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const [{ data: events, error: eventError }, storedOrders] = await Promise.all([
      database.from("store_analytics_events")
        .select("visitor_id,event_type,path,product_slug,created_at")
        .gte("created_at", start.toISOString())
        .order("created_at", { ascending: false })
        .limit(20000),
      reconcileOrderTotals(),
    ]);
    if (eventError) throw eventError;

    const includedOrders = storedOrders
      .filter((order) => order.createdAt && new Date(order.createdAt) >= start && isRevenueEligibleOrder(order))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const pageEvents = (events ?? []).filter((event) => event.event_type === "page_view");
    const uniqueVisitors = new Set(pageEvents.map((event) => event.visitor_id)).size;
    const pageCounts = new Map<string, number>();
    const productViews = new Map<string, number>();
    const productAdds = new Map<string, number>();
    for (const event of events ?? []) {
      if (event.event_type === "page_view") pageCounts.set(event.path, (pageCounts.get(event.path) ?? 0) + 1);
      if (event.product_slug && event.event_type === "product_view") {
        productViews.set(event.product_slug, (productViews.get(event.product_slug) ?? 0) + 1);
      }
      if (event.product_slug && event.event_type === "add_to_cart") {
        productAdds.set(event.product_slug, (productAdds.get(event.product_slug) ?? 0) + 1);
      }
    }

    const daily = Array.from({ length: days }, (_, index) => {
      const date = new Date(start);
      date.setUTCDate(start.getUTCDate() + index);
      const key = date.toISOString().slice(0, 10);
      return { date: key, visits: 0, orders: 0 };
    });
    const dailyByDate = new Map(daily.map((day) => [day.date, day]));
    for (const event of pageEvents) {
      const day = dailyByDate.get(String(event.created_at).slice(0, 10));
      if (day) day.visits += 1;
    }
    for (const order of includedOrders) {
      const day = dailyByDate.get(String(order.createdAt).slice(0, 10));
      if (day) day.orders += 1;
    }

    const productRevenue = includedOrders.reduce((sum, order) => sum + (Number.isSafeInteger(order.productSubtotal) ? order.productSubtotal : calculateProductSubtotal(order.items) ?? 0), 0);
    const orderValue = productRevenue;
    const orderAdjustments = 0;
    const visits = pageEvents.length;
    const topPages = [...pageCounts]
      .map(([path, views]) => ({ path, views }))
      .sort((a, b) => b.views - a.views);
    const pageResults = topPages.slice(0, 50);
    for (const path of ["/", "/story"]) {
      if (!pageResults.some((page) => page.path === path)) pageResults.push({ path, views: pageCounts.get(path) ?? 0 });
    }
    return c.json({
      periodDays: days,
      visits,
      uniqueVisitors,
      clicks: (events ?? []).filter((event) => event.event_type === "click").length,
      productViews: (events ?? []).filter((event) => event.event_type === "product_view").length,
      addToCart: (events ?? []).filter((event) => event.event_type === "add_to_cart").length,
      checkoutStarts: (events ?? []).filter((event) => event.event_type === "checkout_start").length,
      orders: includedOrders.length,
      orderValue,
      productRevenue,
      orderAdjustments,
      averageOrderValue: includedOrders.length ? Math.round(orderValue / includedOrders.length) : 0,
      conversionRate: visits ? (includedOrders.length / visits) * 100 : 0,
      daily,
      topPages: pageResults,
      topProducts: [...new Set([...productViews.keys(), ...productAdds.keys()])]
        .map((slug) => ({ slug, views: productViews.get(slug) ?? 0, adds: productAdds.get(slug) ?? 0 }))
        .sort((a, b) => b.views + b.adds - a.views - a.adds),
      recentOrders: includedOrders.slice(0, 8),
    });
  } catch (error) {
    console.log("Admin insights error", error);
    return c.json({ error: "Unable to load store insights" }, 500);
  }
});

app.get(`${prefix}/admin/access`, async (c) => {
  const user = await requireAdmin(c);
  if (!user) return c.json({ error: "Authentication required" }, 401);
  const adminEmails = normalizeAdminEmails(Deno.env.get("ADMIN_EMAILS") ?? "");
  const isOwner = isAdminUser(user, adminEmails);
  const teamMember = isOwner ? null : await kv.get(`team:${user.email.trim().toLowerCase()}`);
  if (teamMember?.status === "invited") {
    teamMember.status = "active";
    await kv.set(`team:${user.email.trim().toLowerCase()}`, teamMember);
  }
  return c.json({ isOwner, role: isOwner ? "owner" : teamMember?.role ?? null, permissions: isOwner ? ADMIN_PERMISSIONS : permissionsForRole(teamMember?.role, teamMember?.permissions) });
});

const defaultTeamAccountSettings = { emailNotifications: true, compactTables: false, sessionAlerts: true };
app.get(`${prefix}/admin/account-settings`, async (c) => {
  const user = await requireAdmin(c);
  if (!user) return c.json({ error: "Authentication required" }, 401);
  const saved = await kv.get(`account-settings:${user.id}`);
  return c.json({ ...defaultTeamAccountSettings, ...(saved && typeof saved === "object" ? saved : {}) });
});
app.put(`${prefix}/admin/account-settings`, async (c) => {
  const user = await requireAdmin(c);
  if (!user) return c.json({ error: "Authentication required" }, 401);
  const input = await c.req.json();
  const settings = {
    emailNotifications: input?.emailNotifications !== false,
    compactTables: input?.compactTables === true,
    sessionAlerts: input?.sessionAlerts !== false,
  };
  await kv.set(`account-settings:${user.id}`, settings);
  return c.json(settings);
});

app.get(`${prefix}/admin/push/config`, async (c) => {
  if (!(await requireAdmin(c))) return c.json({ error: "Authentication required" }, 401);
  const { publicKey, privateKey } = pushConfig();
  return c.json({ publicKey: publicKey && privateKey ? publicKey : null });
});

app.post(`${prefix}/admin/push/subscriptions`, async (c) => {
  const user = await requireAdmin(c);
  if (!user) return c.json({ error: "Authentication required" }, 401);
  const { publicKey, privateKey } = pushConfig();
  if (!publicKey || !privateKey) return c.json({ error: "Phone alerts are not configured on the server" }, 503);
  try {
    const input = await c.req.json();
    const subscription = input?.subscription;
    const endpoint = typeof subscription?.endpoint === "string" ? subscription.endpoint : "";
    const p256dh = subscription?.keys?.p256dh;
    const auth = subscription?.keys?.auth;
    if (!endpoint.startsWith("https://") || typeof p256dh !== "string" || typeof auth !== "string") {
      return c.json({ error: "A valid browser push subscription is required" }, 400);
    }
    const adminEmails = normalizeAdminEmails(Deno.env.get("ADMIN_EMAILS") ?? "");
    const isOwner = isAdminUser(user, adminEmails);
    const teamMember = isOwner ? null : await kv.get(`team:${user.email.trim().toLowerCase()}`);
    if (!isOwner && !teamMember) return c.json({ error: "Admin access is required" }, 403);
    const key = await pushSubscriptionKey(endpoint);
    await kv.set(key, { key, userId: user.id, email: user.email.trim().toLowerCase(), owner: isOwner, subscription: { endpoint, keys: { p256dh, auth } }, updatedAt: new Date().toISOString() });
    return c.json({ success: true });
  } catch (error) {
    console.log("Push subscription save error", error);
    return c.json({ error: "Unable to save phone alert subscription" }, 500);
  }
});

app.delete(`${prefix}/admin/push/subscriptions`, async (c) => {
  const user = await requireAdmin(c);
  if (!user) return c.json({ error: "Authentication required" }, 401);
  try {
    const input = await c.req.json();
    const endpoint = typeof input?.endpoint === "string" ? input.endpoint : "";
    if (!endpoint.startsWith("https://")) return c.json({ error: "A valid endpoint is required" }, 400);
    const key = await pushSubscriptionKey(endpoint);
    const stored = await kv.get(key);
    if (stored?.userId !== user.id) return c.json({ error: "Subscription not found" }, 404);
    await kv.del(key);
    return c.json({ success: true });
  } catch (error) {
    console.log("Push subscription delete error", error);
    return c.json({ error: "Unable to remove phone alert subscription" }, 500);
  }
});

app.get(`${prefix}/admin/accounting/expenses`, async (c) => {
  if (!(await requireAdmin(c, "accounting.read"))) return c.json({ error: "Accounting access required" }, 403);
  return c.json(await kv.getByPrefix("expense:"));
});
app.post(`${prefix}/admin/accounting/expenses`, async (c) => {
  if (!(await requireAdmin(c, "accounting.manage"))) return c.json({ error: "Accounting management access required" }, 403);
  const input = await c.req.json(); const amount = Number(input.amount);
  if (!Number.isSafeInteger(amount) || amount <= 0 || typeof input.description !== "string" || !input.description.trim() || typeof input.date !== "string") return c.json({ error: "Enter a valid expense description, date, and whole amount" }, 400);
  const productSlugs = Array.isArray(input.productSlugs) ? [...new Set(input.productSlugs.filter((slug: unknown) => typeof slug === "string").map((slug: string) => slug.trim().slice(0, 120)).filter(Boolean))].slice(0, 100) : typeof input.productSlug === "string" ? [input.productSlug.trim().slice(0, 120)] : [];
  const orderIds = Array.isArray(input.orderIds) ? [...new Set(input.orderIds.filter((orderId: unknown) => typeof orderId === "string").map((orderId: string) => orderId.trim().slice(0, 120)).filter(Boolean))].slice(0, 100) : typeof input.orderId === "string" ? [input.orderId.trim().slice(0, 120)] : [];
  const rawProductQuantities = input.productQuantities && typeof input.productQuantities === "object" ? input.productQuantities : {};
  const productQuantities = Object.fromEntries(productSlugs.map((slug: string) => [slug, Number(rawProductQuantities[slug] ?? (slug === input.productSlug ? input.quantity : 1))] as const));
  if (input.type === "product" && (!productSlugs.length || Object.values(productQuantities).some((quantity: any) => !Number.isSafeInteger(quantity) || quantity < 1))) return c.json({ error: "Choose products and enter at least one piece for each" }, 400);
  const safeInput = { ...input }; delete safeInput.productSlug; delete safeInput.orderId;
  const id = crypto.randomUUID(); const expense = { ...safeInput, id, amount, type: input.type === "product" ? "product" : "operating", date: input.date.slice(0, 10), category: String(input.category ?? "Other").slice(0, 80), description: input.description.trim().slice(0, 300), productSlugs, productQuantities, orderIds, ...(productSlugs.length === 1 ? { productSlug: productSlugs[0], quantity: productQuantities[productSlugs[0]] } : {}), ...(orderIds.length === 1 ? { orderId: orderIds[0] } : {}), createdAt: nowIso() };
  await kv.set(`expense:${id}`, expense); await auditAdminAction(c, "created", "expense", id, `Recorded expense ${expense.description}.`); return c.json(expense, 201);
});
app.delete(`${prefix}/admin/accounting/expenses/:id`, async (c) => {
  if (!(await requireAdmin(c, "accounting.manage"))) return c.json({ error: "Accounting management access required" }, 403);
  const id = c.req.param("id"); const item = await kv.get(`expense:${id}`); if (!item) return c.json({ error: "Expense not found" }, 404); await kv.del(`expense:${id}`); await auditAdminAction(c, "deleted", "expense", id, `Deleted expense ${item.description}.`); return c.json({ success: true });
});
app.post(`${prefix}/admin/upload`, async (c) => {
  const user = await requireAdmin(c, ["products.manage", "content.manage"]); if (!user) return c.json({ error: "Content or product management access required" }, 403);
  try {
    const form = await c.req.formData(); const file = form.get("file"); const kind = form.get("kind");
    if (!(file instanceof File) || !["image", "video"].includes(String(kind))) return c.json({ error: "A valid image or video file is required" }, 400);
    if (file.size <= 0 || file.size > (kind === "video" ? 100 : 10) * 1024 * 1024) return c.json({ error: "File exceeds the upload size limit" }, 413);
    const header = new Uint8Array(await file.slice(0, 32).arrayBuffer());
    const media = detectMediaUpload(String(kind), header);
    if (!media) return c.json({ error: "Unsupported or invalid media file" }, 415);
    const path = `${kind}s/${crypto.randomUUID()}.${media.extension}`;
    const storage = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!); const bucket = "shaba-media";
    const { error } = await storage.storage.from(bucket).upload(path, file, { contentType: media.contentType, upsert: false });
    if (error) { console.log("Storage upload failed", error); return c.json({ error: "Upload failed" }, 500); }
    const { data } = storage.storage.from(bucket).getPublicUrl(path); return c.json({ url: data.publicUrl }, 201);
  } catch (error) { console.log("Admin media upload error", error); return c.json({ error: "Unable to upload media" }, 500); }
});
app.get(`${prefix}/admin/notifications`, async (c) => {
  const user = await requireAdmin(c); if (!user) return c.json({ error: "Authentication required" }, 401);
  const member = await kv.get(`team:${user.email.trim().toLowerCase()}`); const isOwner = isAdminUser(user, normalizeAdminEmails(Deno.env.get("ADMIN_EMAILS") ?? ""));
  const rows = await kv.getByPrefix("notification:"); const visible = rows.filter((item: any) => isOwner || item.permissions?.some((permission: string) => hasAdminPermission(member, permission))).map((item: any) => ({ ...item, read: (item.readBy ?? []).includes(user.id) })).sort((a: any, b: any) => b.createdAt.localeCompare(a.createdAt)); return c.json(visible.slice(0, 100));
});
app.post(`${prefix}/admin/notifications/:id/read`, async (c) => {
  const user = await requireAdmin(c); if (!user) return c.json({ error: "Authentication required" }, 401);
  const key = `notification:${c.req.param("id")}`; const item = await kv.get(key); if (!item) return c.json({ error: "Notification not found" }, 404); item.readBy = [...new Set([...(item.readBy ?? []), user.id])]; await kv.set(key, item); return c.json({ success: true });
});
app.post(`${prefix}/admin/activity`, async (c) => {
  const user = await requireAdmin(c); if (!user) return c.json({ error: "Authentication required" }, 401);
  const input = await c.req.json(); const resource = String(input.resource ?? "").slice(0, 80); const resourceId = String(input.resourceId ?? "").slice(0, 120); const id = crypto.randomUUID(); await kv.set(`activity:${id}`, { id, actorId: user.id, actorEmail: user.email, action: "viewed", resource, resourceId, summary: `Viewed ${resource}${resourceId ? ` ${resourceId}` : ""}.`, createdAt: nowIso() }); return c.json({ success: true }, 201);
});
app.get(`${prefix}/admin/team/:email/activity`, async (c) => {
  if (!(await hasOwnerAccess(c))) return c.json({ error: "Owner access required" }, 403);
  const email = decodeURIComponent(c.req.param("email")).toLowerCase(); return c.json((await kv.getByPrefix("activity:")).filter((item: any) => item.actorEmail?.toLowerCase() === email).sort((a: any, b: any) => b.createdAt.localeCompare(a.createdAt)).slice(0, 100));
});
app.get(`${prefix}/admin/team`, async (c) => {
  if (!(await hasOwnerAccess(c))) return c.json({ error: "Owner access required" }, 403);
  return c.json(await kv.getByPrefix("team:"));
});

app.get(`${prefix}/admin/order-assignees`, async (c) => {
  if (!(await requireAdmin(c, "orders.manage"))) return c.json({ error: "Order management access required" }, 403);
  const members = await kv.getByPrefix("team:");
  return c.json(members.filter((member: any) => member.status !== "revoked" && member.role === "employee").map((member: any) => ({ email: member.email })));
});

app.get(`${prefix}/admin/settings/payroll`, async (c) => {
  if (!(await hasOwnerAccess(c))) return c.json({ error: "Owner access required" }, 403);
  return c.json(await getPayrollSettings());
});

app.put(`${prefix}/admin/settings/payroll`, async (c) => {
  if (!(await hasOwnerAccess(c))) return c.json({ error: "Owner access required" }, 403);
  const input = await c.req.json();
  const rate = Number(input?.defaultCommissionBif);
  if (!Number.isSafeInteger(rate) || rate < 0 || rate > 100_000_000) {
    return c.json({ error: "Enter a whole-number default commission between 0 and 100,000,000 BIF." }, 400);
  }
  const settings = { defaultCommissionBif: rate, updatedAt: new Date().toISOString() };
  await kv.set("settings:payroll", settings);
  await auditAdminAction(c, "updated", "settings", "payroll", `Changed the default commission to ${new Intl.NumberFormat("en-US").format(rate)} BIF per pair sold.`);
  return c.json(settings);
});

app.get(`${prefix}/admin/earnings`, async (c) => {
  const user = await requireAdmin(c);
  if (!user?.email) return c.json({ error: "Authentication required" }, 401);
  const email = user.email.trim().toLowerCase();
  const member = await kv.get(`team:${email}`);
  if (!member || member.role !== "employee") return c.json({ error: "Employee earnings access required" }, 403);
  return c.json(await getEmployeePayroll(email));
});

app.get(`${prefix}/admin/payroll/summary`, async (c) => {
  if (!(await hasOwnerAccess(c))) return c.json({ error: "Owner access required" }, 403);
  await backfillEligibleCommissions();
  const members = (await kv.getByPrefix("team:")).filter((member: any) => member.role === "employee" && member.status !== "revoked");
  const summaries = [];
  for (const member of members) {
    const payroll = await getEmployeePayroll(member.email);
    summaries.push({
      email: payroll.email,
      role: member.role,
      status: member.status,
      commissionRateBif: payroll.commissionRateBif,
      confirmedOrders: payroll.confirmedOrders,
      confirmedPieces: payroll.confirmedPieces,
      earnedBif: payroll.earnedBif,
      paidBif: payroll.paidBif,
      remainingBif: payroll.remainingBif,
      payouts: payroll.payouts,
      orders: payroll.orders,
    });
  }
  return c.json(summaries.sort((a: any, b: any) => b.remainingBif - a.remainingBif));
});

app.post(`${prefix}/admin/payroll/payout`, async (c) => {
  if (!(await hasOwnerAccess(c))) return c.json({ error: "Owner access required" }, 403);
  const user = await requireAdmin(c);
  const input = await c.req.json();
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const amountBif = Number(input.amountBif);
  const note = typeof input.note === "string" ? input.note.trim().slice(0, 500) : "";
  const member = await kv.get(`team:${email}`);
  if (!member || member.role !== "employee") return c.json({ error: "Employee not found" }, 404);
  if (!Number.isSafeInteger(amountBif) || amountBif <= 0) return c.json({ error: "Enter a payout amount greater than 0 BIF." }, 400);
  const payroll = await getEmployeePayroll(email);
  if (amountBif > payroll.remainingBif) return c.json({ error: `Payout cannot exceed the remaining balance of ${payroll.remainingBif} BIF.` }, 400);
  const payout = {
    id: crypto.randomUUID(),
    email,
    amountBif,
    note,
    paidAt: new Date().toISOString(),
    paidBy: user?.email?.trim().toLowerCase() ?? "owner",
  };
  await kv.set(`payroll-payout:${payout.id}`, payout);
  await auditAdminAction(c, "paid", "payroll", email, `Recorded a ${new Intl.NumberFormat("en-US").format(amountBif)} BIF employee payout${note ? `: ${note}` : "."}`);
  await createInAppNotification("Employee payout recorded", `${email} received ${new Intl.NumberFormat("en-US").format(amountBif)} BIF.`, "accounting", ["accounting.manage"]);
  return c.json(payout, 201);
});

async function getEmployeePayroll(email: string) {
  const normalizedEmail = email.trim().toLowerCase();
  await backfillEligibleCommissions();
  const member = await kv.get(`team:${normalizedEmail}`);
  const payroll = await getPayrollSettings();
  const memberRate = Number(member?.commissionRateBif);
  const commissionRateBif = Number.isSafeInteger(memberRate) && memberRate >= 0 ? memberRate : payroll.defaultCommissionBif;
  const orders = (await kv.getByPrefix("order:"))
    .filter((order: any) => order.assignedEmployee === normalizedEmail && isRevenueEligibleOrder(order))
    .map((order: any) => ({
      orderId: order.id,
      status: order.status,
      date: order.commissionEarnedAt ?? order.updatedAt ?? order.createdAt,
      pieces: Number.isSafeInteger(order.commissionPieces) && order.commissionPieces >= 0 ? order.commissionPieces : (Array.isArray(order.items) ? order.items.reduce((sum: number, item: any) => sum + (Number.isSafeInteger(item?.quantity) && item.quantity > 0 ? item.quantity : 0), 0) : 0),
      commissionBif: Number.isSafeInteger(order.commissionUnitRateBif) && order.commissionUnitRateBif >= 0
        ? order.commissionUnitRateBif * (Number.isSafeInteger(order.commissionPieces) && order.commissionPieces >= 0 ? order.commissionPieces : (Array.isArray(order.items) ? order.items.reduce((sum: number, item: any) => sum + (Number.isSafeInteger(item?.quantity) && item.quantity > 0 ? item.quantity : 0), 0) : 0))
        : Number.isSafeInteger(order.commissionRateBif) && order.commissionRateBif >= 0 ? order.commissionRateBif : commissionRateBif * (Array.isArray(order.items) ? order.items.reduce((sum: number, item: any) => sum + (Number.isSafeInteger(item?.quantity) && item.quantity > 0 ? item.quantity : 0), 0) : 0),
    }))
    .sort((a: any, b: any) => b.date.localeCompare(a.date));
  const earnedBif = orders.reduce((sum: number, order: any) => sum + order.commissionBif, 0);
  const payouts = (await kv.getByPrefix("payroll-payout:"))
    .filter((payout: any) => payout.email === normalizedEmail)
    .sort((a: any, b: any) => b.paidAt.localeCompare(a.paidAt));
  const paidBif = payouts.reduce((sum: number, payout: any) => sum + Number(payout.amountBif || 0), 0);
  return {
    email: normalizedEmail,
    commissionRateBif,
    confirmedOrders: orders.length,
    confirmedPieces: orders.reduce((sum: number, order: any) => sum + order.pieces, 0),
    earnedBif,
    paidBif,
    remainingBif: Math.max(0, earnedBif - paidBif),
    payouts,
    orders,
  };
}

app.post(`${prefix}/admin/team`, async (c) => {
  if (!(await hasOwnerAccess(c))) return c.json({ error: "Owner access required" }, 403);
  const input = await c.req.json(); const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : ""; const password = typeof input.password === "string" ? input.password : "";
  if (!email.includes("@") || password.length < 8) return c.json({ error: "A valid email and password of at least 8 characters are required" }, 400);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!); const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) return c.json({ error: error?.message ?? "Unable to create team account" }, 400);
  const role = String(input.role ?? "order_manager"); const permissions = permissionsForRole(role, Array.isArray(input.permissions) ? input.permissions : []);
  const member = { email, role, permissions, status: "invited", userId: data.user.id, createdAt: nowIso(), ...(role === "employee" ? { commissionRateBif: Number.isSafeInteger(Number(input.commissionRateBif)) && Number(input.commissionRateBif) >= 0 ? Number(input.commissionRateBif) : (await getPayrollSettings()).defaultCommissionBif } : {}) };
  await kv.set(`team:${email}`, member); await auditAdminAction(c, "created", "team", email, `Created team account for ${email}.`); return c.json(member, 201);
});
app.put(`${prefix}/admin/team/:email`, async (c) => {
  if (!(await hasOwnerAccess(c))) return c.json({ error: "Owner access required" }, 403);
  const email = decodeURIComponent(c.req.param("email")).toLowerCase(); const member = await kv.get(`team:${email}`); if (!member) return c.json({ error: "Team member not found" }, 404); const input = await c.req.json(); const role = String(input.role ?? member.role); const updated = { ...member, role, permissions: permissionsForRole(role, Array.isArray(input.permissions) ? input.permissions : []), ...(role === "employee" ? { commissionRateBif: Number.isSafeInteger(Number(input.commissionRateBif)) && Number(input.commissionRateBif) >= 0 ? Number(input.commissionRateBif) : (await getPayrollSettings()).defaultCommissionBif } : {}) }; await kv.set(`team:${email}`, updated); await auditAdminAction(c, "updated", "team", email, `Updated team permissions for ${email}.`); return c.json(updated);
});
app.delete(`${prefix}/admin/team/:email`, async (c) => {
  if (!(await hasOwnerAccess(c))) return c.json({ error: "Owner access required" }, 403);
  const email = decodeURIComponent(c.req.param("email")).toLowerCase(); const member = await kv.get(`team:${email}`); if (!member) return c.json({ error: "Team member not found" }, 404); await kv.set(`team:${email}`, { ...member, status: "revoked", revokedAt: nowIso() }); if (member.userId) { const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!); const { error } = await admin.auth.admin.deleteUser(member.userId); if (error) console.log("Team auth user cleanup failed", error); } await auditAdminAction(c, "revoked", "team", email, `Revoked team account for ${email}.`); return c.json({ success: true });
});
// Supabase Edge Runtime invokes the default export for each HTTP request.
export default app;






