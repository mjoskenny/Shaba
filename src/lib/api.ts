import type { Product } from "../data";
import type { SiteMediaItem, StoryContent } from "./site-content";
import { apiBase, assertSupabaseConfigured, supabase, supabaseAnonKey } from "./supabase";

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  assertSupabaseConfigured();
  const { data } = await supabase.auth.getSession();
  const timeoutSignal = AbortSignal.timeout(15_000);
  const response = await fetch(`${apiBase}${path}`, {
    ...options,
    signal: options.signal ? AbortSignal.any([options.signal, timeoutSignal]) : timeoutSignal,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${data.session?.access_token ?? supabaseAnonKey}`,
      ...options.headers,
    },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const status = `HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ""}`;
    throw new Error(body?.error ?? body?.message ?? `Request failed (${status})`);
  }
  return response.json();
}

export async function getProducts() {
  try {
    return await request<Product[]>("/products");
  } catch {
    return [];
  }
}

export async function getProduct(slug: string) {
  try {
    return await request<Product>(`/products/${slug}`);
  } catch {
    return null;
  }
}

export const adminApi = {
  measurementAppointments: () => request<MeasurementAppointment[]>("/admin/measurement-appointments"),
  updateMeasurementAppointment: (id: string, status: MeasurementAppointment["status"]) => request<MeasurementAppointment>(`/admin/measurement-appointments/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify({ status }) }),
  siteMedia: () => request<SiteMediaItem[]>("/admin/site-content"),
  saveSiteMedia: (items: SiteMediaItem[]) => request<SiteMediaItem[]>("/admin/site-content", {
    method: "PUT",
    body: JSON.stringify({ items }),
  }),
  storyContent: () => request<StoryContent | null>("/admin/story-content"),
  saveStoryContent: (content: StoryContent) => request<StoryContent>("/admin/story-content", {
    method: "PUT",
    body: JSON.stringify(content),
  }),
  products: () => request<Product[]>("/admin/products"),
  insights: (days: 7 | 30 | 90) => request<StoreInsights>(`/admin/insights?days=${days}`),
  categories: () => request<CategoryRecord[]>("/admin/categories"),
  saveCategory: (name: string) => request<CategoryRecord>("/admin/categories", {
    method: "POST",
    body: JSON.stringify({ name }),
  }),
  deleteCategory: (slug: string) => request<{ success: boolean }>(`/admin/categories/${encodeURIComponent(slug)}`, { method: "DELETE" }),
  orders: () => request<OrderRecord[]>("/admin/orders"),
  access: () => request<AdminAccess>("/admin/access"),
  team: () => request<TeamMemberRecord[]>("/admin/team"),
  orderAssignees: () => request<OrderAssignee[]>("/admin/order-assignees"),
  payrollSettings: () => request<PayrollSettings>("/admin/settings/payroll"),
  savePayrollSettings: (settings: PayrollSettings) => request<PayrollSettings>("/admin/settings/payroll", { method: "PUT", body: JSON.stringify(settings) }),
  earnings: () => request<EmployeeEarnings>("/admin/earnings"),
  payrollSummaries: () => request<EmployeePayrollSummary[]>("/admin/payroll/summary"),
  recordPayout: (email: string, amountBif: number, note = "") => request<EmployeePayout>("/admin/payroll/payout", { method: "POST", body: JSON.stringify({ email, amountBif, note }) }),
  teamActivity: (email: string) => request<AdminActivityRecord[]>(`/admin/team/${encodeURIComponent(email)}/activity`),
  inviteTeamMember: (member: { email: string; password: string; role: TeamRole; permissions: AdminPermission[]; commissionRateBif?: number }) => request<TeamMemberRecord>("/admin/team", {
    method: "POST",
    body: JSON.stringify(member),
  }),
  updateTeamMember: (email: string, member: { role: TeamRole; permissions: AdminPermission[]; commissionRateBif?: number }) => request<TeamMemberRecord>(`/admin/team/${encodeURIComponent(email)}`, {
    method: "PUT",
    body: JSON.stringify(member),
  }),
  deleteTeamMember: (email: string) => request<{ success: boolean }>(`/admin/team/${encodeURIComponent(email)}`, { method: "DELETE" }),
  pushPublicKey: () => request<{ publicKey: string | null }>("/admin/push/config"),
  savePushSubscription: (subscription: PushSubscriptionJSON) => request<{ success: boolean }>("/admin/push/subscriptions", {
    method: "POST",
    body: JSON.stringify({ subscription }),
  }),
  deletePushSubscription: (endpoint: string) => request<{ success: boolean }>("/admin/push/subscriptions", {
    method: "DELETE",
    body: JSON.stringify({ endpoint }),
  }),
  createOrder: (order: Omit<OrderRecord, "id">) => request<OrderRecord>("/admin/orders", {
    method: "POST",
    body: JSON.stringify(order),
  }),
  deleteOrder: (id: string) => request<{ success: boolean }>(`/admin/orders/${encodeURIComponent(id)}`, { method: "DELETE" }),
  saveProduct: (product: Product, originalSlug?: string) =>
    request<Product>(originalSlug ? `/admin/products/${encodeURIComponent(originalSlug)}` : "/admin/products", {
      method: originalSlug ? "PUT" : "POST",
      body: JSON.stringify(product),
    }),
  deleteProduct: (slug: string) => request<{ success: boolean }>(`/admin/products/${encodeURIComponent(slug)}`, { method: "DELETE" }),
  updateOrder: (id: string, order: Partial<Omit<OrderRecord, "id">> | string) =>
    request<OrderRecord>(`/admin/orders/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(typeof order === "string" ? { status: order } : order) }),
  uploadImage: async (file: File) => uploadAdminMedia(file, "image"),
  uploadVideo: async (file: File) => uploadAdminMedia(file, "video"),
  notifications: () => request<AdminNotification[]>("/admin/notifications"),
  markNotificationRead: (id: string) => request<{ success: boolean }>(`/admin/notifications/${encodeURIComponent(id)}/read`, { method: "POST" }),
  trackAdminActivity: (resource: string, resourceId = "") => request<{ success: boolean }>("/admin/activity", { method: "POST", body: JSON.stringify({ resource, resourceId }) }),
  expenses: () => request<ExpenseRecord[]>("/admin/accounting/expenses"),
  saveExpense: (expense: Omit<ExpenseRecord, "id" | "createdAt" | "systemGenerated"> & { type: "product" | "operating" }) => request<ExpenseRecord>("/admin/accounting/expenses", { method: "POST", body: JSON.stringify(expense) }),
  deleteExpense: (id: string) => request<{ success: boolean }>(`/admin/accounting/expenses/${encodeURIComponent(id)}`, { method: "DELETE" }),
  accountSettings: async () => {
    try {
      const settings = await request<TeamAccountSettings>("/admin/account-settings");
      await cacheTeamAccountSettings(settings);
      return settings;
    } catch (error) {
      if (!isNotFound(error)) throw error;
      return await cachedTeamAccountSettings();
    }
  },
  saveAccountSettings: async (settings: TeamAccountSettings) => {
    try {
      const saved = await request<TeamAccountSettings>("/admin/account-settings", { method: "PUT", body: JSON.stringify(settings) });
      await cacheTeamAccountSettings(saved);
      return saved;
    } catch (error) {
      if (!isNotFound(error)) throw error;
      await cacheTeamAccountSettings(settings);
      return settings;
    }
  },
};

const defaultTeamAccountSettings: TeamAccountSettings = { emailNotifications: true, compactTables: false, sessionAlerts: true };
function isNotFound(error: unknown) { return error instanceof Error && /HTTP 404\b/.test(error.message); }
async function accountSettingsCacheKey() {
  const { data } = await supabase.auth.getSession();
  return `shaba:account-settings:${data.session?.user.id ?? "team"}`;
}
async function cachedTeamAccountSettings(): Promise<TeamAccountSettings> {
  try { return { ...defaultTeamAccountSettings, ...JSON.parse(localStorage.getItem(await accountSettingsCacheKey()) ?? "{}") }; }
  catch { return { ...defaultTeamAccountSettings }; }
}
async function cacheTeamAccountSettings(settings: TeamAccountSettings) {
  try { localStorage.setItem(await accountSettingsCacheKey(), JSON.stringify(settings)); } catch { /* Browser storage may be unavailable. */ }
}

async function uploadAdminMedia(file: File, kind: "image" | "video") {
    assertSupabaseConfigured();
    const { data } = await supabase.auth.getSession();
    const form = new FormData();
    form.append("file", file);
    form.append("kind", kind);
    const response = await fetch(`${apiBase}/admin/upload`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${data.session?.access_token ?? supabaseAnonKey}`,
      },
      body: form,
    });
    const body = await response.json().catch(() => ({ error: "Upload failed" }));
    if (!response.ok) throw new Error(body.error ?? body.message ?? "Upload failed");
    return body as { url: string };
}

export const storeContentApi = {
  siteMedia: () => request<SiteMediaItem[]>("/site-content"),
  storyContent: () => request<StoryContent | null>("/story-content"),
};

export type StoreInsights = {
  periodDays: number;
  visits: number;
  uniqueVisitors: number;
  clicks: number;
  productViews: number;
  addToCart: number;
  checkoutStarts: number;
  orders: number;
  orderValue: number;
  productRevenue: number;
  orderAdjustments: number;
  averageOrderValue: number;
  conversionRate: number;
  daily: Array<{ date: string; visits: number; orders: number }>;
  topPages: Array<{ path: string; views: number }>;
  topProducts: Array<{ slug: string; views: number; adds: number }>;
  recentOrders: OrderRecord[];
};

export type CategoryRecord = {
  slug: string;
  name: string;
};

export type OrderCustomer = {
  name: string;
  phone: string;
  fulfillment: string;
  area: string;
  note: string;
};

export const createOrder = (
  items: Array<{ slug: string; name: string; quantity: number; size: string; price: string; image: string }>,
  total: string,
  customer: OrderCustomer,
  signal?: AbortSignal,
) =>
  request<OrderRecord>("/orders", {
    method: "POST",
    signal,
    body: JSON.stringify({ items, total, customer }),
  });

export type MeasurementAppointment = {
  id: string;
  name: string;
  phone: string;
  email: string;
  preferredDate: string;
  preferredTime: string;
  service: string;
  productSlug?: string;
  productName?: string;
  notes: string;
  status: "new" | "confirmed" | "completed" | "cancelled";
  createdAt: string;
  updatedAt?: string;
};

export const createMeasurementAppointment = (appointment: Omit<MeasurementAppointment, "id" | "status" | "createdAt" | "updatedAt">) =>
  request<MeasurementAppointment>("/measurement-appointments", {
    method: "POST",
    body: JSON.stringify(appointment),
  });

export type OrderRecord = {
  id: string;
  source?: "store" | "custom";
  assignedEmployee?: string;
  /** Total commission snapshot for this eligible order. */
  commissionRateBif?: number;
  commissionUnitRateBif?: number;
  commissionPieces?: number;
  commissionEarnedAt?: string;
  items: Array<{ slug?: string; name: string; quantity: number; size?: string; price?: string; lineTotal?: number; image?: string }>;
  total: string;
  /** Advance payment recorded by order-management staff; storefront orders default to zero. */
  advancePaid?: number;
  productSubtotal?: number;
  orderAdjustment?: number;
  status: string;
  createdAt: string;
  updatedAt?: string;
  customer?: OrderCustomer;
};

const confirmedOrderStatuses = new Set(["confirmed", "making", "ready", "completed"]);
export const isConfirmedOrder = (order: Pick<OrderRecord, "status">) => confirmedOrderStatuses.has(order.status);
export const parseOrderPrice = (value: string | number | undefined) => Number(String(value ?? "").replace(/\D/g, "")) || 0;
export const calculateProductSubtotal = (items: OrderRecord["items"]) => items.reduce((sum, item) => sum + parseOrderPrice(item.price) * item.quantity, 0);
export const countOrderPairs = (order: Pick<OrderRecord, "items" | "commissionPieces">) =>
  Number.isSafeInteger(order.commissionPieces) && (order.commissionPieces ?? 0) >= 0
    ? order.commissionPieces ?? 0
    : order.items.reduce((sum, item) => sum + (Number.isSafeInteger(item.quantity) && item.quantity > 0 ? item.quantity : 0), 0);
export const calculateOrderCommission = (order: Pick<OrderRecord, "items" | "commissionPieces" | "commissionRateBif" | "commissionUnitRateBif">) => {
  if (Number.isSafeInteger(order.commissionUnitRateBif) && (order.commissionUnitRateBif ?? -1) >= 0) {
    return (order.commissionUnitRateBif ?? 0) * countOrderPairs(order);
  }
  return Number.isSafeInteger(order.commissionRateBif) && (order.commissionRateBif ?? -1) >= 0 ? order.commissionRateBif ?? 0 : 0;
};
export const getOrderPaymentSummary = (order: Pick<OrderRecord, "total" | "productSubtotal" | "items" | "advancePaid">) => {
  const total = parseOrderPrice(order.total) || order.productSubtotal || calculateProductSubtotal(order.items);
  const advancePaid = Math.min(total, Math.max(0, Number.isSafeInteger(order.advancePaid) ? order.advancePaid ?? 0 : 0));
  return { total, advancePaid, balanceDue: Math.max(0, total - advancePaid) };
};

export type AdminPermission = "orders.read" | "orders.manage" | "products.read" | "products.manage" | "content.manage" | "analytics.read" | "accounting.read" | "accounting.manage";
export type TeamRole = "employee" | "order_manager" | "catalog_manager" | "content_manager" | "analyst" | "custom";
export type TeamMemberRecord = { email: string; role: TeamRole; permissions: AdminPermission[]; status: "invited" | "active"; userId?: string | null; commissionRateBif?: number; createdAt: string };
export type OrderAssignee = { email: string };
export type PayrollSettings = { defaultCommissionBif: number };
export type EmployeePayout = {
  id: string;
  email: string;
  amountBif: number;
  note: string;
  paidAt: string;
  paidBy: string;
};
export type EmployeeEarnings = {
  email: string;
  commissionRateBif: number;
  confirmedOrders: number;
  confirmedPieces: number;
  earnedBif: number;
  paidBif: number;
  remainingBif: number;
  payouts: EmployeePayout[];
  orders: Array<{ orderId: string; status: string; date: string; pieces: number; commissionBif: number }>;
};
export type EmployeePayrollSummary = {
  email: string;
  role: TeamRole;
  status: "invited" | "active" | "revoked";
  commissionRateBif: number;
  confirmedOrders: number;
  confirmedPieces: number;
  earnedBif: number;
  paidBif: number;
  remainingBif: number;
  payouts: EmployeePayout[];
  orders: Array<{ orderId: string; status: string; date: string; pieces: number; commissionBif: number }>;
};
export type AdminActivityRecord = { id: string; actorId: string; actorEmail: string; action: string; resource: string; resourceId: string; summary: string; createdAt: string };
export type AdminAccess = { isOwner: boolean; role?: TeamRole | "owner" | null; permissions: AdminPermission[] };
export type TeamAccountSettings = { emailNotifications: boolean; compactTables: boolean; sessionAlerts: boolean };
export type AdminNotification = {
  id: string;
  title: string;
  body: string;
  category: "orders" | "products" | "content" | "team" | "accounting";
  permissions: AdminPermission[];
  readBy: string[];
  read: boolean;
  createdAt: string;
};
export type ExpenseRecord = {
  id: string;
  date: string;
  type: "product" | "operating" | "salary";
  category: string;
  description: string;
  amount: number;
  productSlug?: string;
  productSlugs?: string[];
  productQuantities?: Record<string, number>;
  quantity?: number;
  orderId?: string;
  orderIds?: string[];
  employeeEmail?: string;
  systemGenerated?: boolean;
  createdAt: string;
};
