import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import BrandLogo from "../components/BrandLogo";
import AccountingPanel from "../components/admin/AccountingPanel";
import AdminIcon, { type AdminIconName } from "../components/admin/AdminIcon";
import AdminNotificationControl from "../components/admin/AdminNotificationControl";
import AdminUploadEditors from "../components/admin/AdminUploadEditors";
import EarningsPanel from "../components/admin/EarningsPanel";
import ExportCsvButton from "../components/admin/ExportCsvButton";
import ExpensesPanel from "../components/admin/ExpensesPanel";
import OrderEditorModal from "../components/admin/OrderEditorModal";
import OrderExpensesPanel from "../components/admin/OrderExpensesPanel";
import PayrollPanel from "../components/admin/PayrollPanel";
import SettingsPanel from "../components/admin/SettingsPanel";
import TeamEditorModal from "../components/admin/TeamEditorModal";
import { normalizeProductSizes, type Product } from "../data";
import { adminApi, calculateOrderCommission, calculateProductSubtotal, countOrderPairs, getOrderPaymentSummary, isConfirmedOrder, type AdminAccess, type AdminActivityRecord, type AdminPermission, type EmployeeEarnings, type EmployeePayrollSummary, type ExpenseRecord, type OrderAssignee, type OrderRecord, type PayrollSettings, type StoreInsights, type TeamMemberRecord, type TeamRole } from "../lib/api";
import { createSiteMediaEntry, defaultStoryContent, siteMediaSections, type SiteMediaItem, type StoryContent } from "../lib/site-content";
import { isSupabaseConfigured, supabase } from "../lib/supabase";
import { LanguageSwitcher, useLanguage } from "../lib/i18n";

const emptyProduct: Product = { slug: "", name: "", category: "", audience: ["Women", "Men"], price: "", costPrice: "", image: "", images: [], description: "", inventory: 0, published: true, sizes: ["One size"] };
type Tab = "overview" | "orders" | "customers" | "products" | "categories" | "homepage" | "stories" | "team" | "accounting" | "expenses" | "payroll" | "my-earnings" | "settings";
type Detail = { type: "order"; id: string } | { type: "customer"; id: string } | { type: "product"; id: string } | { type: "category"; id: string } | { type: "media"; id: string } | { type: "team-member"; id: string } | { type: "story" };
type CustomerSummary = { key: string; name: string; phone: string; orders: OrderRecord[]; confirmedOrders: number; value: number; lastOrder: string; fulfillment: string; area: string };
type Editor = "product" | "media" | "story" | "category" | null;
type NewExpense = Omit<ExpenseRecord, "id" | "createdAt" | "systemGenerated"> & { type: "operating" | "product" };
const detailId = (detail: Detail | null) => detail && detail.type !== "story" ? detail.id : "";
const statuses = ["new", "confirmed", "making", "ready", "completed", "cancelled"];
const rolePermissionPresets: Record<TeamRole, AdminPermission[]> = {
  employee: [],
  order_manager: ["orders.read", "orders.manage"],
  catalog_manager: ["products.read", "products.manage"],
  content_manager: ["content.manage"],
  analyst: ["orders.read", "products.read", "analytics.read"],
  custom: [],
};
const money = (value: number) => `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value)} BIF`;
const amount = (value: string | number) => Number(String(value).replace(/[^\d.-]/g, "")) || 0;
const teamRoleLabel = (role: TeamRole) => role === "employee" ? "Sales associate" : role.replaceAll("_", " ");
const productSubtotal = (order: OrderRecord) => order.productSubtotal ?? calculateProductSubtotal(order.items);

export default function ModernAdminPage() {
  const { t } = useLanguage();
  const [session, setSession] = useState<Session | null>(null);
  const activeUserId = useRef<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [tab, setTab] = useState<Tab>("overview");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [period, setPeriod] = useState<7 | 30 | 90>(30);
  const [insights, setInsights] = useState<StoreInsights | null>(null);
  const [insightsError, setInsightsError] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Array<{ slug: string; name: string }>>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [media, setMedia] = useState<SiteMediaItem[]>([]);
  const [story, setStory] = useState<StoryContent>(defaultStoryContent);
  const [access, setAccess] = useState<AdminAccess | null>(null);
  const [team, setTeam] = useState<TeamMemberRecord[]>([]);
  const [assignees, setAssignees] = useState<OrderAssignee[]>([]);
  const [payrollSettings, setPayrollSettings] = useState<PayrollSettings>({ defaultCommissionBif: 8000 });
  const [accountSettings, setAccountSettings] = useState({ emailNotifications: true, compactTables: false, sessionAlerts: true });
  const [earnings, setEarnings] = useState<EmployeeEarnings | null>(null);
  const [payrollSummaries, setPayrollSummaries] = useState<EmployeePayrollSummary[]>([]);
  const [teamCommissionRate, setTeamCommissionRate] = useState(8000);
  const [teamActivity, setTeamActivity] = useState<AdminActivityRecord[]>([]);
  const [teamActivityBusy, setTeamActivityBusy] = useState(false);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [editor, setEditor] = useState<Editor>(null);
  const [productEditorOpen, setProductEditorOpen] = useState(false);
  const [mediaEditorOpen, setMediaEditorOpen] = useState(false);
  const [storyEditorOpen, setStoryEditorOpen] = useState(false);
  const [orderEditorOpen, setOrderEditorOpen] = useState(false);
  const [teamEditorOpen, setTeamEditorOpen] = useState(false);
  const [productDraft, setProductDraft] = useState<Product | null>(null);
  const [orderDraft, setOrderDraft] = useState<OrderRecord | null>(null);
  const [mediaDraft, setMediaDraft] = useState<SiteMediaItem>(createSiteMediaEntry());
  const [storyDraft, setStoryDraft] = useState<StoryContent>(defaultStoryContent);
  const [categoryDraft, setCategoryDraft] = useState("");
  const [teamEmail, setTeamEmail] = useState("");
  const [teamPassword, setTeamPassword] = useState("");
  const [teamRole, setTeamRole] = useState<TeamRole>("order_manager");
  const [teamPermissions, setTeamPermissions] = useState<AdminPermission[]>(["orders.read", "orders.manage"]);
  const [editingTeamEmail, setEditingTeamEmail] = useState<string>();
  const [sizes, setSizes] = useState("One size");
  const [originalSlug, setOriginalSlug] = useState<string>();
  const [search, setSearch] = useState("");
  const [orderFilter, setOrderFilter] = useState("all");
  const [productCategoryFilter, setProductCategoryFilter] = useState("all");
  const [productStatusFilter, setProductStatusFilter] = useState("all");
  const [customerSort, setCustomerSort] = useState<"value" | "recent" | "orders">("value");
  const [homepageSectionFilter, setHomepageSectionFilter] = useState("all");
  const [teamRoleFilter, setTeamRoleFilter] = useState("all");
  const [teamStatusFilter, setTeamStatusFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  const loadInProgress = useRef(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const activeDetailId = detailId(detail);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      const nextUserId = next?.user.id ?? null;
      if (activeUserId.current !== nextUserId) {
        activeUserId.current = nextUserId;
        setAccess(null);
        setMessage("");
        setTab("overview");
        setDetail(null);
        setInsights(null);
        setInsightsError("");
        setProducts([]);
        setCategories([]);
        setOrders([]);
        setMedia([]);
        setTeam([]);
        setExpenses([]);
        setEarnings(null);
        setPayrollSummaries([]);
      }
      setSession(next);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const load = async () => {
    if (loadInProgress.current) return;
    loadInProgress.current = true;
    setBusy(true);
    try {
      const currentAccess = await adminApi.access();
      setAccess(currentAccess);
      const can = (permission: AdminPermission) => currentAccess.isOwner || currentAccess.permissions.includes(permission) || (permission === "orders.read" && currentAccess.permissions.includes("orders.manage")) || (permission === "products.read" && currentAccess.permissions.includes("products.manage")) || (permission === "accounting.read" && currentAccess.permissions.includes("accounting.manage")) || (permission === "analytics.read" && (currentAccess.role === "analyst" || currentAccess.permissions.includes("accounting.read") || currentAccess.permissions.includes("accounting.manage")));
      const results = await Promise.allSettled([
        can("products.read") ? adminApi.products() : Promise.resolve(null),
        can("products.read") ? adminApi.categories() : Promise.resolve(null),
        can("orders.read") ? adminApi.orders() : Promise.resolve(null),
        (currentAccess.isOwner || can("analytics.read")) ? adminApi.insights(period) : Promise.resolve(null),
        can("content.manage") ? adminApi.siteMedia() : Promise.resolve(null),
        can("content.manage") ? adminApi.storyContent() : Promise.resolve(null),
        currentAccess.isOwner ? adminApi.team() : Promise.resolve(null),
        (currentAccess.isOwner || currentAccess.permissions.some((permission) => permission.startsWith("accounting."))) ? adminApi.expenses() : Promise.resolve(null),
        can("orders.manage") ? adminApi.orderAssignees() : Promise.resolve(null),
        currentAccess.isOwner ? adminApi.payrollSettings() : Promise.resolve(null),
        currentAccess.isOwner ? Promise.resolve(null) : currentAccess.role === "employee" ? adminApi.earnings() : Promise.resolve(null),
        currentAccess.isOwner ? adminApi.payrollSummaries() : Promise.resolve(null),
        adminApi.accountSettings(),
      ]);
      if (results[0].status === "fulfilled" && results[0].value) setProducts(results[0].value);
      if (results[1].status === "fulfilled" && results[1].value) setCategories(results[1].value);
      if (results[2].status === "fulfilled" && results[2].value) setOrders([...results[2].value].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      if (results[3].status === "fulfilled") { setInsights(results[3].value ?? null); setInsightsError(""); }
      else if (currentAccess.isOwner || can("analytics.read")) { const reason = results[3].reason instanceof Error ? results[3].reason.message : "Unable to load store analytics"; setInsightsError(reason); setMessage(reason); }
      if (results[4].status === "fulfilled" && results[4].value) setMedia(results[4].value);
      if (results[5].status === "fulfilled" && results[5].value) setStory({ ...defaultStoryContent, ...results[5].value });
      if (results[6].status === "fulfilled" && results[6].value) setTeam(results[6].value);
      if (results[7]?.status === "fulfilled" && results[7].value) setExpenses(results[7].value);
      if (results[8]?.status === "fulfilled" && results[8].value) setAssignees(results[8].value);
      if (results[9]?.status === "fulfilled" && results[9].value) setPayrollSettings(results[9].value);
      if (results[10]?.status === "fulfilled" && results[10].value) setEarnings(results[10].value);
      if (results[11]?.status === "fulfilled" && results[11].value) setPayrollSummaries(results[11].value as EmployeePayrollSummary[]);
      else if (results[10]?.status === "rejected") setMessage(results[10].reason instanceof Error ? results[10].reason.message : "Unable to load your earnings");
      if (results[12]?.status === "fulfilled" && results[12].value) setAccountSettings(results[12].value);
      setLastUpdated(new Date());
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Unable to load admin access";
      setMessage(/timed out|timeout|abort/i.test(reason)
        ? "Supabase admin service timed out. Access and admin pages will load once the Edge Function is available; use Refresh to retry."
        : reason);
    } finally {
      loadInProgress.current = false;
      setBusy(false);
    }
  };
  useEffect(() => {
    if (!session) return;
    void load();
    const refresh = () => { if (document.visibilityState === "visible") void load(); };
    const interval = window.setInterval(refresh, 30_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => { window.clearInterval(interval); window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", refresh); };
  }, [session, period]);
  useEffect(() => {
    const memberEmail = detail?.type === "team-member" ? detail.id : "";
    if (!session || !memberEmail) return;
    let active = true;
    setTeamActivityBusy(true);
    void adminApi.teamActivity(memberEmail).then((activity) => {
      if (active) setTeamActivity(activity);
    }).catch((error) => {
      if (active) setMessage(error instanceof Error ? error.message : "Unable to load team activity");
    }).finally(() => { if (active) setTeamActivityBusy(false); });
    return () => { active = false; };
  }, [session, detail?.type, activeDetailId]);
  useEffect(() => {
    if (!session) return;
    void adminApi.trackAdminActivity(detail?.type ?? tab, activeDetailId).catch(() => undefined);
  }, [session, tab, detail?.type, activeDetailId]);
  useLayoutEffect(() => {
    if (editor === "story") {
      setStoryDraft({ ...story });
      setStoryEditorOpen(true);
      setEditor(null);
    }
  }, [editor, story]);

  const customers = useMemo(() => {
    const grouped = new Map<string, CustomerSummary>();
    orders.forEach((order) => {
      const customer = order.customer;
      if (!customer) return;
      const key = customer.phone?.trim() || customer.name?.trim().toLowerCase() || "unknown";
      const current = grouped.get(key) ?? { key, name: customer.name || "Customer", phone: customer.phone || "", orders: [], confirmedOrders: 0, value: 0, lastOrder: order.createdAt, fulfillment: customer.fulfillment || "", area: customer.area || "" };
      current.orders.push(order);
      if (isConfirmedOrder(order)) { current.confirmedOrders += 1; current.value += amount(order.total); }
      if (order.createdAt > current.lastOrder) current.lastOrder = order.createdAt;
      grouped.set(key, current);
    });
    return [...grouped.values()].sort((a, b) => b.value - a.value);
  }, [orders]);

  const signIn = async (event: FormEvent) => {
    event.preventDefault();
    setMessage("");
    if (!isSupabaseConfigured) { setMessage("Supabase is not configured."); return; }
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setMessage(error.message);
  };
  const openProduct = (product?: Product) => {
    if (!can("products.manage")) return;
    const value = product ? { ...product, images: product.images ?? [] } : { ...emptyProduct, category: categories[0]?.name ?? "" };
    setProductDraft(value); setOriginalSlug(product?.slug); setSizes(normalizeProductSizes(value.sizes).join(", ")); setProductEditorOpen(true);
  };
  const openMedia = (item?: SiteMediaItem) => { if (!can("content.manage")) return; setMediaDraft(item ? { ...item } : { ...createSiteMediaEntry(), id: "" }); setMediaEditorOpen(true); };
  const openOrder = (order?: OrderRecord) => {
    setOrderDraft(order ? { ...order, customer: { name: "", phone: "", fulfillment: "Pickup", area: "", note: "", ...order.customer }, items: order.items.map((item) => ({ ...item })) } : {
      id: "", source: "custom", assignedEmployee: "", items: [{ name: "", quantity: 1, size: "", price: "" }], total: "0 BIF", status: "new", createdAt: new Date().toISOString(), customer: { name: "", phone: "", fulfillment: "Pickup", area: "", note: "" },
    });
    setOrderEditorOpen(true);
  };
  const saveOrder = async (data: OrderRecord) => {
    data.customer = { name: data.customer?.name ?? "", phone: data.customer?.phone ?? "", fulfillment: data.customer?.fulfillment ?? "Pickup", area: data.customer?.area ?? "", note: data.customer?.note ?? "" };
    setBusy(true);
    try {
      if (data.id) await adminApi.updateOrder(data.id, data);
      else {
        const { id: _id, ...newOrder } = data;
        await adminApi.createOrder(newOrder);
      }
      setOrderEditorOpen(false); setDetail(null); setMessage(data.id ? "Order updated" : "Order created"); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to save order"); setBusy(false); }
  };
  const deleteOrder = async (id: string) => {
    if (!confirm(t("Permanently delete this order? This cannot be undone."))) return;
    try { await adminApi.deleteOrder(id); setDetail(null); await load(); setMessage("Order deleted"); } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to delete order"); }
  };
  const openTeamEditor = (member?: TeamMemberRecord) => {
    if (!access?.isOwner) return;
    setEditingTeamEmail(member?.email);
    setTeamEmail(member?.email ?? "");
    setTeamPassword("");
    setTeamRole(member?.role ?? "order_manager");
    setTeamPermissions(member?.permissions ?? rolePermissionPresets[member?.role ?? "order_manager"]);
    setTeamCommissionRate(member?.commissionRateBif ?? payrollSettings.defaultCommissionBif);
    setTeamEditorOpen(true);
  };
  const saveTeamMember = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    try {
      const payload = { role: teamRole, permissions: teamPermissions, ...(teamRole === "employee" ? { commissionRateBif: teamCommissionRate } : {}) };
      if (editingTeamEmail) await adminApi.updateTeamMember(editingTeamEmail, payload);
      else await adminApi.inviteTeamMember({ email: teamEmail, password: teamPassword, ...payload });
      setTeamPassword(""); setTeamEditorOpen(false); setMessage(editingTeamEmail ? "Team permissions updated" : "Team account created with the initial password"); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to save team member"); setBusy(false); }
  };
  const removeTeamMember = async (email: string) => {
    if (!confirm(`${t("Remove teammate")} ${email} ${t("from the SHABA team?")}`)) return;
    try { await adminApi.deleteTeamMember(email); setDetail(null); await load(); setMessage("Team member removed"); } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to remove team member"); }
  };
  const uploadVideo = async (file: File, callback: (url: string) => void) => {
    setBusy(true);
    try { const { url } = await adminApi.uploadVideo(file); callback(url); } catch (error) { setMessage(error instanceof Error ? error.message : "Video upload failed"); }
    finally { setBusy(false); }
  };
  const saveProduct = async (event: FormEvent) => {
    event.preventDefault();
    if (!productDraft) return;
    if (!productDraft.image.trim()) { setMessage("Upload a product cover image before saving"); return; }
    setBusy(true);
    try { await adminApi.saveProduct({ ...productDraft, sizes: normalizeProductSizes(sizes), inventory: Number(productDraft.inventory ?? 0) }, originalSlug); setProductEditorOpen(false); setMessage("Product saved"); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Unable to save product"); setBusy(false); }
  };
  const deleteProduct = async (slug: string) => {
    if (!confirm(t("Delete this product permanently?"))) return;
    try { await adminApi.deleteProduct(slug); setDetail(null); await load(); setMessage("Product deleted"); } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to delete product"); }
  };
  const saveCategory = async (event: FormEvent) => {
    event.preventDefault();
    if (!can("products.manage")) return;
    if (!categoryDraft.trim()) return;
    try { await adminApi.saveCategory(categoryDraft); setCategoryDraft(""); setEditor(null); await load(); setMessage("Category saved"); } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to save category"); }
  };
  const deleteCategory = async (slug: string) => {
    if (!confirm(t("Delete this category?"))) return;
    try { await adminApi.deleteCategory(slug); setDetail(null); await load(); setMessage("Category deleted"); } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to delete category"); }
  };
  const updateOrder = async (id: string, status: string) => {
    if (!can("orders.manage")) return;
    try { await adminApi.updateOrder(id, status); await load(); setMessage("Order status updated"); } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to update order"); }
  };
  const uploadImage = async (file: File, callback: (url: string) => void) => {
    setBusy(true);
    try { const { url } = await adminApi.uploadImage(file); callback(url); } catch (error) { setMessage(error instanceof Error ? error.message : "Upload failed"); }
    finally { setBusy(false); }
  };
  const saveMedia = async (event: FormEvent) => {
    event.preventDefault();
    if (mediaDraft.mediaType === "video" ? !mediaDraft.video?.trim() : !mediaDraft.image.trim()) { setMessage("Upload an image or hero video before saving"); return; }
    const item = { ...mediaDraft, id: mediaDraft.id || `shaba-media-${Date.now()}`, title: mediaDraft.title.trim(), image: mediaDraft.mediaType === "video" ? "" : mediaDraft.image.trim(), video: mediaDraft.mediaType === "video" ? mediaDraft.video?.trim() : "", href: mediaDraft.href.trim() || "/shop", alt: mediaDraft.alt.trim() || mediaDraft.title.trim() };
    const next = [...media.filter((entry) => entry.id !== item.id), item];
    try { const saved = await adminApi.saveSiteMedia(next); setMedia(saved); setMediaEditorOpen(false); setMessage("Homepage content published"); } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to save content"); }
  };
  const deleteMedia = async (id: string) => {
    if (!confirm(t("Remove this homepage content item?"))) return;
    try { const saved = await adminApi.saveSiteMedia(media.filter((item) => item.id !== id)); setMedia(saved); setDetail(null); setMessage("Content removed"); } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to remove content"); }
  };
  const saveStory = async (event: FormEvent) => {
    event.preventDefault();
    if (!storyDraft.image.trim()) { setMessage("Upload a story image before publishing"); return; }
    try { const saved = await adminApi.saveStoryContent(storyDraft); setStory(saved); setStoryEditorOpen(false); setEditor(null); setMessage("Story published"); } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to save story"); }
  };

  const saveExpense = async (expense: NewExpense) => {
    setBusy(true);
    try { await adminApi.saveExpense(expense); setMessage("Expense recorded"); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Unable to record expense"); setBusy(false); }
  };
  const deleteExpense = async (id: string) => {
    setBusy(true);
    try { await adminApi.deleteExpense(id); setMessage("Expense deleted"); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Unable to delete expense"); setBusy(false); }
  };

  const savePayrollSettings = async (settings: PayrollSettings) => {
    setBusy(true);
    try { setPayrollSettings(await adminApi.savePayrollSettings(settings)); setMessage("Default commission saved"); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Unable to save payroll settings"); setBusy(false); }
  };
  const saveAccountSettings = async (settings: typeof accountSettings) => {
    setBusy(true);
    try { setAccountSettings(await adminApi.saveAccountSettings(settings)); setMessage("Workspace preferences saved"); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Unable to save workspace preferences"); }
    finally { setBusy(false); }
  };
  const changePassword = async (password: string) => {
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw error;
  };
  const saveMemberCommission = async (member: TeamMemberRecord, rate: number) => {
    setBusy(true);
    try {
      await adminApi.updateTeamMember(member.email, { role: member.role, permissions: member.permissions, commissionRateBif: rate });
      setMessage(`Commission rate saved for ${member.email}`);
      await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to save sales associate rate"); setBusy(false); }
  };

  const recordEmployeePayout = async (email: string, amountBif: number, note: string) => {
    setBusy(true);
    try { await adminApi.recordPayout(email, amountBif, note); setMessage(`Payout recorded for ${email}`); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Unable to record payout"); setBusy(false); }
  };
  const commissionExpenses: ExpenseRecord[] = orders.filter((order) => isConfirmedOrder(order) && order.assignedEmployee).map((order) => {
    const earnedAt = order.commissionEarnedAt ?? order.updatedAt ?? order.createdAt;
    return {
      id: `commission:${order.id}`, date: earnedAt.slice(0, 10), type: "salary", category: "Sales associate commission",
      description: `Commission for ${countOrderPairs(order)} pairs - confirmed order #${order.id.slice(0, 8)}`, amount: calculateOrderCommission(order),
      orderId: order.id, employeeEmail: order.assignedEmployee, systemGenerated: true, createdAt: earnedAt,
    };
  });
  const expenseLedger = [...expenses, ...commissionExpenses];

  const nav: Array<[Tab, string, AdminIconName]> = [["overview", "Overview", "dashboard"], ["orders", "Orders", "orders"], ["customers", "Customers", "customers"], ["products", "Products", "products"], ["categories", "Categories", "categories"], ["homepage", "Homepage", "homepage"], ["stories", "Stories", "stories"], ["team", "Team", "team"], ["accounting", "Analytics", "accounting"], ["expenses", "Expenses", "expense"], ["payroll", "Payroll", "accounting"], ["my-earnings", "My earnings", "revenue"], ["settings", "Settings", "settings"]];
  const can = (permission: AdminPermission) => Boolean(access?.isOwner || access?.permissions.includes(permission) || (permission === "orders.read" && access?.permissions.includes("orders.manage")) || (permission === "products.read" && access?.permissions.includes("products.manage")) || (permission === "accounting.read" && access?.permissions.includes("accounting.manage")) || (permission === "analytics.read" && (access?.role === "analyst" || access?.permissions.includes("accounting.read") || access?.permissions.includes("accounting.manage"))));
  const visibleNav = nav.filter(([id]) => {
    if (id === "overview") return true;
    if (!access) return false;
    if (id === "team" || id === "payroll") return access.isOwner;
    if (id === "settings") return true;
    if (id === "accounting") return access.isOwner || can("analytics.read") || can("accounting.read");
    if (id === "expenses") return access.isOwner || can("accounting.read");
    if (id === "my-earnings") return !access.isOwner && access.role === "employee";
    if (id === "orders" || id === "customers") return can("orders.read");
    if (id === "products" || id === "categories") return can("products.read");
    if (id === "homepage" || id === "stories") return can("content.manage");
    return false;
  });
  const normalizedSearch = search.trim().toLowerCase();
  const filteredOrders = orders.filter((order) => (orderFilter === "all" || order.status === orderFilter) && `${order.id} ${order.customer?.name ?? ""} ${order.customer?.phone ?? ""}`.toLowerCase().includes(normalizedSearch));
  const filteredProducts = products.filter((product) => `${product.name} ${product.category} ${product.slug}`.toLowerCase().includes(normalizedSearch) && (productCategoryFilter === "all" || product.category === productCategoryFilter) && (productStatusFilter === "all" || (productStatusFilter === "published" ? product.published !== false : product.published === false)));
  const filteredCustomers = customers.filter((customer) => `${customer.name} ${customer.phone}`.toLowerCase().includes(normalizedSearch)).sort((a, b) => customerSort === "recent" ? b.lastOrder.localeCompare(a.lastOrder) : customerSort === "orders" ? b.orders.length - a.orders.length : b.value - a.value);
  const filteredCategories = categories.filter((category) => `${category.name} ${category.slug}`.toLowerCase().includes(normalizedSearch));
  const filteredMedia = media.filter((item) => `${item.title} ${item.section}`.toLowerCase().includes(normalizedSearch) && (homepageSectionFilter === "all" || item.section === homepageSectionFilter));
  const filteredTeam = team.filter((member) => `${member.email} ${member.role} ${member.status}`.toLowerCase().includes(normalizedSearch) && (teamRoleFilter === "all" || member.role === teamRoleFilter) && (teamStatusFilter === "all" || member.status === teamStatusFilter));
  const pageViews = (path: string) => insights?.topPages.find((page) => page.path === path)?.views ?? 0;
  const refreshInsights = async () => {
    try { setInsights(await adminApi.insights(period)); setInsightsError(""); }
    catch (error) { setInsightsError(error instanceof Error ? error.message : "Unable to load store analytics"); }
  };

  if (!session) return (
    <main className="grid min-h-screen bg-[#10261f] lg:grid-cols-[1.05fr_.95fr]">
      <section className="hidden flex-col justify-between p-14 text-[#f7f2e8] lg:flex"><div><BrandLogo className="w-40 text-[#f7f2e8]"/><p className="mt-8 text-xs uppercase tracking-[.24em] text-[#d4b05c]">{t("Store administration")}</p></div><h1 className="max-w-xl text-6xl font-semibold leading-[.98] tracking-tight">{t("Your craft, your commerce, in clear view.")}</h1><p className="text-sm text-white/55">{t("A considered workspace for the SHABA team.")}</p></section>
      <section className="relative flex items-center justify-center p-6"><div className="absolute right-6 top-6 text-[#10261f]"><LanguageSwitcher /></div><form onSubmit={signIn} className="w-full max-w-md rounded-[28px] bg-[#f7f2e8] p-8 text-[#10261f] shadow-2xl sm:p-11"><BrandLogo className="w-36 text-[#10261f]"/><p className="mt-8 text-xs font-bold uppercase tracking-[.18em] text-[#9a7647]">{t("Administration")}</p><h2 className="mt-3 text-4xl font-semibold tracking-tight">{t("Welcome back")}</h2><label className="mt-8 block text-xs font-semibold">Email<input className="mt-2 w-full rounded-xl border border-[#10261f]/10 bg-white px-4 py-3.5 outline-none focus:border-[#c29a3d]" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label><label className="mt-4 block text-xs font-semibold">Password<input className="mt-2 w-full rounded-xl border border-[#10261f]/10 bg-white px-4 py-3.5 outline-none focus:border-[#c29a3d]" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label><button className="mt-7 w-full rounded-xl bg-[#10261f] py-4 text-sm font-bold text-white transition hover:bg-[#24463b]">{t("Sign in")}</button>{message && <p className="mt-4 text-sm text-red-700">{message}</p>}</form></section>
    </main>
  );

  const selectedOrder = detail?.type === "order" ? orders.find((o) => o.id === detail.id) : undefined;
  const selectedCustomer = detail?.type === "customer" ? customers.find((c) => c.key === detail.id) : undefined;
  const selectedProduct = detail?.type === "product" ? products.find((p) => p.slug === detail.id) : undefined;
  const selectedCategory = detail?.type === "category" ? categories.find((c) => c.slug === detail.id) : undefined;
  const selectedMedia = detail?.type === "media" ? media.find((item) => item.id === detail.id) : undefined;
  const selectedTeamMember = detail?.type === "team-member" ? team.find((member) => member.email === detail.id) : undefined;
  const topProduct = (slug: string) => insights?.topProducts.find((item) => item.slug === slug);
  const memberEarnings = (email: string) => orders.filter((order) => order.assignedEmployee === email && isConfirmedOrder(order)).reduce((sum, order) => sum + calculateOrderCommission(order), 0);

  return (
    <div className="min-h-screen bg-[#f4f5f2] text-[#17231f]">
      <aside className="admin-sidebar fixed inset-y-0 left-0 z-30 hidden w-[252px] flex-col bg-[#10261f] p-5 text-white lg:flex">
        <div className="rounded-2xl bg-[#f7f2e8] px-4 py-3"><BrandLogo className="w-36 text-[#10261f]"/><p className="mt-2 text-[9px] font-semibold uppercase tracking-[.16em] text-[#7d806f]">{t("Store administration")}</p></div>
        <nav className="mt-8 min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">{visibleNav.map(([id, label, icon]) => <button key={id} aria-current={tab === id ? "page" : undefined} onClick={() => { setTab(id); setDetail(null); setSearch(""); }} className={`flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm transition ${tab === id ? "bg-white text-[#10261f] shadow-sm" : "text-white/65 hover:bg-white/10 hover:text-white"}`}><AdminIcon name={icon} size={17} className="shrink-0"/>{t(label)}{id === "orders" && orders.filter((order) => order.status === "new").length > 0 && <span className="ml-auto rounded-full bg-[#d4b05c] px-2 py-0.5 text-[10px] font-bold text-[#10261f]">{orders.filter((order) => order.status === "new").length}</span>}</button>)}</nav>
        <div className="mt-auto rounded-2xl border border-white/10 bg-white/[.04] p-4"><div className="flex items-center justify-between gap-3"><div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-[.12em] text-white/45">Account</p><p className="mt-1 truncate text-xs font-semibold text-white">{session.user.email}</p></div><span className="shrink-0 rounded-full bg-[#d4b05c]/15 px-2.5 py-1 text-[9px] font-bold text-[#e3c879]">{access?.isOwner ? t("Owner") : access?.role === "employee" ? t("Sales Associate") : t((access?.role ?? "Team").replaceAll("_", " "))}</span></div><button type="button" onClick={() => supabase.auth.signOut()} className="mt-3 inline-flex w-full items-center justify-between border-t border-white/10 pt-3 text-xs font-semibold text-[#d4b05c]"><span>{t("Sign out")}</span><AdminIcon name="arrow" size={14}/></button></div>
      </aside>
      <main className="lg:ml-[252px]">
        <header className="sticky top-0 z-20 flex h-[76px] items-center justify-between bg-[#f4f5f2]/95 px-5 backdrop-blur lg:px-9"><div className="flex items-center gap-3"><div className="hidden size-9 place-items-center rounded-xl bg-white text-[#8a744f] shadow-sm sm:grid"><AdminIcon name={nav.find(([id]) => id === tab)?.[2] ?? "dashboard"} size={17}/></div><div><h1 className="text-lg font-bold">{detail ? t("Workspace / Details") : t(nav.find(([id]) => id === tab)?.[1] ?? "Overview")}</h1></div></div><div className="flex items-center gap-3"><LanguageSwitcher/><span className="hidden text-[10px] text-[#17231f]/40 xl:block">Updated {lastUpdated?.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) ?? "—"}</span><AdminNotificationControl/><button type="button" onClick={() => void load()} className="inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-[#17231f]/10 bg-white transition hover:border-[#10261f]/40" aria-label="Refresh dashboard" title="Refresh"><AdminIcon name="refresh" size={16} className={busy ? "animate-spin" : ""}/></button><button type="button" onClick={() => supabase.auth.signOut()} className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#10261f] px-3.5 py-2.5 text-xs font-semibold text-white lg:hidden"><span>{t("Sign out")}</span><AdminIcon name="arrow" size={13}/></button></div></header>
        <div className="p-4 sm:p-6 lg:p-9">
          {message && <div className="mb-5 flex items-center justify-between rounded-xl border border-[#b69a61]/30 bg-[#fffaf0] px-4 py-3 text-sm shadow-sm"><span>{message}</span><button aria-label="Dismiss message" onClick={() => setMessage("")} className="text-xl leading-none"><AdminIcon name="close" size={16}/></button></div>}
          <nav className="mb-5 flex gap-2 overflow-x-auto pb-1 lg:hidden">{visibleNav.map(([id, label, icon]) => <button key={id} onClick={() => { setTab(id); setDetail(null); }} className={`inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-xs font-bold ${tab === id ? "bg-[#10261f] text-white" : "bg-white"}`}><AdminIcon name={icon} size={14}/>{t(label)}</button>)}</nav>
          {!access && <div role="status" className="rounded-2xl border border-[#17231f]/[.07] bg-white p-6 text-sm text-[#17231f]/55">Loading account access...</div>}{access && !visibleNav.some(([id]) => id === tab) && <section role="alert" className="max-w-2xl rounded-2xl border border-[#d9caa7] bg-white p-6"><span className="grid size-10 place-items-center rounded-xl bg-[#f4efe2] text-[#8a744f]"><AdminIcon name="team" size={18}/></span><h2 className="mt-4 text-lg font-bold">You do not have access to this page</h2><p className="mt-2 text-sm leading-6 text-[#17231f]/55">Your current role does not include access to {nav.find(([id]) => id === tab)?.[1] ?? "this section"}. Contact an owner to request the required permission.</p><button type="button" onClick={() => { setTab("overview"); setDetail(null); }} className="mt-4 rounded-xl bg-[#10261f] px-4 py-3 text-xs font-bold text-white">Back to overview</button></section>}{access && visibleNav.some(([id]) => id === tab) && <> {!detail && tab === "orders" && can("orders.manage") && <div className="mb-4 flex justify-end"><PrimaryButton onClick={() => openOrder()}>Add order</PrimaryButton></div>}

          {!detail && access && tab === "overview" && <section>
            <div className="flex flex-wrap items-end justify-between gap-5"><div><p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#8a744f]">{access?.isOwner ? t("Owner overview") : access?.role === "employee" ? t("Sales Associate workspace") : `${t((access?.role ?? "team").replaceAll("_", " "))} ${t("workspace")}`}</p><h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">{t(`Good ${new Date().getHours() < 12 ? "morning" : "afternoon"}, team.`)}</h2><p className="mt-2 text-sm text-[#17231f]/55">A focused overview of the areas your account can access.</p></div>{(access?.isOwner || can("analytics.read")) && <label className="admin-period-filter"><span>Reporting period</span><select value={period} onChange={(e) => setPeriod(Number(e.target.value) as 7 | 30 | 90)} className="admin-filter"><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option></select></label>}</div>
            <div className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {(access?.isOwner || can("analytics.read")) && <Metric label="Order revenue" value={money(insights?.orderValue ?? 0)} hint={`${insights?.orders ?? 0} confirmed orders`} icon="revenue"/>}
              {can("orders.read") && <Metric label="Orders to review" value={String(orders.filter((order) => order.status === "new").length)} hint="New orders awaiting action" icon="orders"/>}
              {can("accounting.read") && <Metric label="Recorded expenses" value={money(expenseLedger.reduce((sum, expense) => sum + expense.amount, 0))} hint={`${expenseLedger.length} ledger entries`} icon="accounting"/>}
              {access?.isOwner && <Metric label="Payroll outstanding" value={money(payrollSummaries.reduce((sum, employee) => sum + employee.remainingBif, 0))} hint={`${payrollSummaries.length} sales associate accounts`} icon="revenue"/>}
              {access?.role === "employee" && earnings && <Metric label="My outstanding commission" value={money(earnings.remainingBif)} hint={`${earnings.confirmedOrders} confirmed assigned orders`} icon="revenue"/>}
            </div>
            {(access?.isOwner || can("analytics.read")) && <div className="mt-5 grid gap-5 xl:grid-cols-[1.45fr_.75fr]"><section className="admin-overview-card"><div className="flex items-start justify-between"><div><p className="admin-section-kicker">Traffic & sales</p><h3 className="mt-1 text-lg font-bold">Daily performance</h3></div><span className="admin-period-chip">{period} days</span></div><div className="admin-overview-chart" role="img" aria-label={`Daily store visits and orders in the last ${period} days`}>{insights?.daily.map((day) => { const max = Math.max(1, ...(insights?.daily.map((entry) => entry.visits) ?? [1])); return <div key={day.date} className="admin-overview-day" title={`${day.date}: ${day.visits} visits - ${day.orders} orders`}><div className="admin-overview-bars"><span className="admin-overview-bar admin-overview-visits" style={{ height: `${Math.max(day.visits ? 5 : 2, day.visits / max * 100)}%` }}/><span className="admin-overview-bar admin-overview-orders" style={{ height: `${Math.max(day.orders ? 5 : 2, day.orders / max * 100)}%` }}/></div></div>; })}</div><div className="admin-overview-chart-footer"><div className="admin-chart-legend"><span><i className="admin-legend-visits"/>Visits</span><span><i className="admin-legend-orders"/>Orders</span></div><span>{insights?.visits ?? 0} visits - {insights?.orders ?? 0} orders</span></div></section><section className="admin-funnel-card"><p className="admin-section-kicker">Commerce funnel</p><h3 className="mt-1 text-lg font-bold">Visitor journey</h3><div className="mt-5 space-y-4"><Funnel label="Store visits" value={insights?.visits ?? 0} max={insights?.visits ?? 1}/><Funnel label="Product views" value={insights?.productViews ?? 0} max={insights?.visits ?? 1}/><Funnel label="Added to bag" value={insights?.addToCart ?? 0} max={insights?.visits ?? 1}/><Funnel label="Orders" value={insights?.orders ?? 0} max={insights?.visits ?? 1}/></div></section></div>}
            {can("orders.read") && <section className="admin-table-card mt-5"><div className="admin-table-card-heading"><div><p className="admin-section-kicker">Latest activity</p><h3>Recent orders</h3></div><div className="flex flex-wrap items-center gap-2"><ExportCsvButton filename="recent-orders" headers={["Order ID", "Customer", "Phone", "Placed", "Total BIF", "Advance paid BIF", "Balance due BIF", "Status"]} rows={orders.slice(0, 5).map((order) => { const payment = getOrderPaymentSummary(order); return [order.id, order.customer?.name, order.customer?.phone, order.createdAt, payment.total, payment.advancePaid, payment.balanceDue, order.status]; })}/><button type="button" className="admin-table-action" onClick={() => { setTab("orders"); setSearch(""); }}>All orders <AdminIcon name="arrow" size={14}/></button></div></div><div className="overflow-x-auto"><table className="admin-data-table min-w-[680px]"><thead><tr><th>Order</th><th>Customer</th><th>Placed</th><th>Total</th><th>Status</th><th>Action</th></tr></thead><tbody>{orders.slice(0, 5).map((order) => <tr key={order.id}><td><span className="admin-table-primary">#{order.id.slice(0, 8)}</span></td><td>{order.customer?.name || "Customer"}</td><td>{new Date(order.createdAt).toLocaleDateString()}</td><td className="font-bold">{order.total}</td><td><Status value={order.status}/></td><td><button type="button" className="admin-table-action" onClick={() => { setTab("orders"); setDetail({ type: "order", id: order.id }); }}>View <AdminIcon name="arrow" size={13}/></button></td></tr>)}</tbody></table></div>{orders.length === 0 && <Empty title="No recent orders" text="New orders will appear here."/>}</section>}
            {(can("products.manage") || can("content.manage")) && <div className="mt-5 grid gap-3 sm:grid-cols-3">{can("products.manage") && <QuickAction title="Add a product" subtitle="Expand the collection" onClick={() => openProduct()}/ >}{can("content.manage") && <QuickAction title="Update homepage" subtitle="Refresh store imagery" onClick={() => { setTab("homepage"); setDetail(null); openMedia(); }}/ >}{can("content.manage") && <QuickAction title="Edit our story" subtitle="Keep the brand current" onClick={() => { setTab("stories"); setDetail({ type: "story" }); }}/ >}</div>}
          </section>}

{!detail && tab === "orders" && can("orders.read") && <section><PageHeading eyebrow="Fulfillment" title="Orders" description="Review customer purchases, payments, and remaining balances."/><Toolbar search={search} setSearch={setSearch} count={`${filteredOrders.length} orders`} action={<><select aria-label="Filter by order status" value={orderFilter} onChange={(e) => setOrderFilter(e.target.value)} className="admin-filter"><option value="all">All statuses</option>{statuses.map((status) => <option key={status}>{status}</option>)}</select><ExportCsvButton filename="orders" headers={["Order ID", "Customer", "Phone", "Delivery", "Area", "Items", "Total BIF", "Advance paid BIF", "Balance due BIF", "Status", "Date"]} rows={filteredOrders.map((order) => [order.id, order.customer?.name, order.customer?.phone, order.customer?.fulfillment, order.customer?.area, order.items.map((item) => `${item.name} x ${item.quantity}${item.size ? ` (${item.size})` : ""}`).join("; "), getOrderPaymentSummary(order).total, getOrderPaymentSummary(order).advancePaid, getOrderPaymentSummary(order).balanceDue, order.status, order.createdAt])}/></>}/><div className="admin-table-card"><div className="overflow-x-auto"><table className="admin-data-table min-w-[1120px]"><thead><tr><th>Order</th><th>Customer</th><th>Delivery</th><th>Items</th><th>Total</th><th>Advance paid</th><th>Balance due</th><th>Status</th><th>Actions</th></tr></thead><tbody>{filteredOrders.map((order) => <tr key={order.id} role="link" tabIndex={0} aria-label={`View order ${order.id.slice(0, 8)}`} className="cursor-pointer" onClick={() => setDetail({ type: "order", id: order.id })} onKeyDown={(event) => { if (event.target !== event.currentTarget) return; if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setDetail({ type: "order", id: order.id }); } }}><td><span className="admin-table-primary">#{order.id.slice(0, 8)}<span>{new Date(order.createdAt).toLocaleString()}</span></span></td><td><span className="admin-table-primary">{order.customer?.name || "-"}<span>{order.customer?.phone}</span></span></td><td>{order.customer?.fulfillment || "-"}<span className="admin-table-secondary">{order.customer?.area}</span></td><td className="admin-table-items">{order.items.map((item, index) => <div key={`${item.name}-${index}`}>{item.name} x {item.quantity}</div>)}</td><td className="font-bold">{money(getOrderPaymentSummary(order).total)}</td><td>{money(getOrderPaymentSummary(order).advancePaid)}</td><td className="font-bold">{money(getOrderPaymentSummary(order).balanceDue)}</td><td>{can("orders.manage") ? <select aria-label={`Update order ${order.id.slice(0, 8)} status`} value={order.status} onClick={(event) => event.stopPropagation()} onChange={(event) => void updateOrder(order.id, event.target.value)} className="admin-filter !min-w-0 !px-3 !py-2 !text-[10px]">{statuses.map((status) => <option key={status}>{status}</option>)}</select> : <Status value={order.status}/>}</td><td><div className="admin-row-actions"><button type="button" className="admin-table-action" onClick={(event) => { event.stopPropagation(); setDetail({ type: "order", id: order.id }); }}>Details <AdminIcon name="arrow" size={13}/></button>{can("orders.manage") && <button type="button" className="admin-table-action" onClick={(event) => { event.stopPropagation(); openOrder(order); }}>Edit</button>}</div></td></tr>)}</tbody></table></div>{filteredOrders.length === 0 && <Empty title="No orders found" text="Try a different search or status filter."/>}</div></section>}

          {!detail && tab === "customers" && can("orders.read") && <section><PageHeading eyebrow="Relationships" title="Customers" description="A customer view built from the orders placed in your store."/><Toolbar search={search} setSearch={setSearch} count={`${filteredCustomers.length} customers`} action={<select aria-label="Sort customers" value={customerSort} onChange={(event) => setCustomerSort(event.target.value as typeof customerSort)} className="admin-filter"><option value="value">Highest value</option><option value="recent">Most recent</option><option value="orders">Most orders</option></select>}/><div className="admin-table-card"><div className="overflow-x-auto"><table className="admin-data-table min-w-[700px]"><thead><tr><th>Customer</th><th>Phone</th><th>Orders</th><th>Lifetime value</th><th>Last order</th><th>Action</th></tr></thead><tbody>{filteredCustomers.map((customer) => <tr key={customer.key}><td><button onClick={() => setDetail({ type: "customer", id: customer.key })} className="admin-table-primary">{customer.name}<span>Customer profile</span></button></td><td>{customer.phone || "-"}</td><td>{customer.orders.length}</td><td className="font-bold">{money(customer.value)}</td><td>{new Date(customer.lastOrder).toLocaleDateString()}</td><td><button onClick={() => setDetail({ type: "customer", id: customer.key })} className="admin-table-action">View profile <AdminIcon name="arrow" size={13}/></button></td></tr>)}</tbody></table></div>{filteredCustomers.length === 0 && <Empty title="No customers found" text="Customers will appear after an order is placed, or adjust the search."/>}</div></section>}

          {!detail && tab === "products" && can("products.read") && <section><PageHeading eyebrow="The collection" title="Products" description="Manage your catalog, stock levels and storefront visibility."/><Toolbar search={search} setSearch={setSearch} count={`${filteredProducts.length} products`} action={<><select aria-label="Filter products by category" value={productCategoryFilter} onChange={(event) => setProductCategoryFilter(event.target.value)} className="admin-filter"><option value="all">All categories</option>{categories.map((category) => <option key={category.slug} value={category.name}>{category.name}</option>)}</select><select aria-label="Filter products by visibility" value={productStatusFilter} onChange={(event) => setProductStatusFilter(event.target.value)} className="admin-filter"><option value="all">All visibility</option><option value="published">Published</option><option value="draft">Drafts</option></select>{can("products.manage") && <PrimaryButton onClick={() => openProduct()}>Add product</PrimaryButton>}</>}/><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{filteredProducts.map((product) => { const stats = topProduct(product.slug); return <article key={product.slug} className="admin-product-card overflow-hidden rounded-2xl border border-[#17231f]/[.07] bg-white transition hover:-translate-y-0.5 hover:shadow-lg"><button onClick={() => setDetail({ type: "product", id: product.slug })} className="block w-full text-left"><div className="relative h-52 bg-[#ecece7]"><img src={product.image} alt={product.name} className="h-full w-full object-cover"/><span className="absolute left-3 top-3"><Status value={product.published !== false ? "Published" : "Draft"}/></span></div><div className="p-4"><p className="text-[9px] font-bold uppercase tracking-[.14em] text-[#8a744f]">{product.category}</p><div className="mt-1 flex items-start justify-between gap-3"><h3 className="font-bold">{product.name}</h3><span className="text-xs font-bold">{product.price}</span></div><p className="mt-3 text-[10px] text-[#17231f]/50">{product.inventory ?? 0} in stock - {stats?.views ?? 0} views - {stats?.adds ?? 0} adds</p></div></button>{can("products.manage") && <div className="flex gap-2 border-t border-[#17231f]/[.06] p-3"><button onClick={() => openProduct(product)} className="admin-card-action flex-1">Edit product</button><button onClick={() => setDetail({ type: "product", id: product.slug })} className="admin-card-action admin-card-action-subtle flex-1">View details</button></div>}</article>; })}</div>{filteredProducts.length === 0 && <Empty title="No products match these filters" text="Adjust your search or visibility filters, or add a product."/>}</section>}

          {!detail && tab === "categories" && can("products.read") && <section><PageHeading eyebrow="Catalog structure" title="Categories" description="Keep collections organized and easy to browse."/><Toolbar search={search} setSearch={setSearch} count={`${filteredCategories.length} categories`} action={can("products.manage") && <PrimaryButton onClick={() => { setCategoryDraft(""); setEditor("category"); }}>Add category</PrimaryButton>}/><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{filteredCategories.map((category) => <button key={category.slug} onClick={() => setDetail({ type: "category", id: category.slug })} className="admin-category-card rounded-2xl border border-[#17231f]/[.07] bg-white p-5 text-left transition hover:-translate-y-0.5 hover:shadow-lg"><div className="flex items-start justify-between"><span className="admin-category-icon"><AdminIcon name="categories" size={18}/></span><AdminIcon name="arrow" size={15} className="text-[#8a744f]"/></div><h3 className="mt-5 font-bold">{category.name}</h3><p className="mt-1 text-xs text-[#17231f]/50">{products.filter((product) => product.category === category.name).length} products in collection</p></button>)}</div>{filteredCategories.length === 0 && <Empty title="No categories match your search" text="Create a new category or adjust the search."/>}</section>}

          {!detail && tab === "homepage" && can("content.manage") && <section><PageHeading eyebrow="Storefront" title="Homepage management" description="Manage campaign placements, review their reach, and update the content shoppers see."/><div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Metric label="Homepage placements" value={String(media.length)} hint="Content entries" icon="homepage"/><Metric label="Homepage views" value={String(pageViews("/"))} hint={`Last ${period} days`} icon="◉"/><Metric label="Storefront clicks" value={String(insights?.clicks ?? 0)} hint={`Last ${period} days`} icon="revenue"/><Metric label="Active placements" value={String(media.length)} hint="Configured content slots" icon="categories"/></div><div className="mb-5 grid gap-4 xl:grid-cols-2"><section className="admin-overview-card"><p className="admin-section-kicker">Homepage performance</p><h3 className="mt-1 text-lg font-bold">Reach and shopper activity</h3><div className="mt-4 grid grid-cols-2 gap-3"><Metric label="Page views" value={String(pageViews("/"))} hint={`${period}-day period`} icon="◉"/><Metric label="Tracked clicks" value={String(insights?.clicks ?? 0)} hint="Across the storefront" icon="revenue"/></div></section><section className="admin-overview-card"><p className="admin-section-kicker">Placement overview</p><h3 className="mt-1 text-lg font-bold">Content by placement</h3><div className="mt-3 space-y-2">{siteMediaSections.map((section) => <div key={section.value} className="flex items-center justify-between rounded-xl bg-[#f4f5f2] px-3 py-2 text-xs"><span>{section.label}</span><strong>{media.filter((item) => item.section === section.value).length}</strong></div>)}</div></section></div><PageHeading eyebrow="Storefront content" title="Homepage placements" description="Curate the imagery and campaign placements shown to shoppers."/><Toolbar search={search} setSearch={setSearch} count={`${filteredMedia.length} content items`} action={<><select aria-label="Filter homepage placement" value={homepageSectionFilter} onChange={(event) => setHomepageSectionFilter(event.target.value)} className="admin-filter"><option value="all">All placements</option>{siteMediaSections.map((section) => <option key={section.value} value={section.value}>{section.label}</option>)}</select><PrimaryButton onClick={() => openMedia()}>Add content</PrimaryButton><ExportCsvButton filename="homepage-content" headers={["ID", "Title", "Placement", "Image", "Link", "Views"]} rows={filteredMedia.map((item) => [item.id, item.title, item.section, item.image, item.href, pageViews("/")])}/></>}/><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{filteredMedia.map((item) => <article key={item.id} className="admin-content-card overflow-hidden rounded-2xl border border-[#17231f]/[.07] bg-white"><button onClick={() => setDetail({ type: "media", id: item.id })} className="block w-full text-left"><div className="relative h-48 bg-[#ecece7]"><img src={item.image} alt={item.alt} className="h-full w-full object-cover"/><span className="absolute left-3 top-3 rounded-full bg-white/90 px-3 py-1 text-[9px] font-bold uppercase tracking-wider">{siteMediaSections.find((section) => section.value === item.section)?.label ?? item.section}</span></div><div className="p-4"><h3 className="font-bold">{item.title || "Untitled content"}</h3><p className="mt-1 truncate text-xs text-[#17231f]/45">{item.href}</p><p className="mt-3 text-[10px] text-[#17231f]/50">Homepage views: {pageViews("/")} - {period}-day reporting window</p></div></button><div className="border-t border-[#17231f]/[.06] p-3"><button onClick={() => openMedia(item)} className="admin-card-action w-full">Edit content</button></div></article>)}</div>{filteredMedia.length === 0 && <Empty title="No content matches these filters" text="Add a homepage placement or adjust your search and placement."/>}</section>}

          {!detail && tab === "stories" && can("content.manage") && <section><PageHeading eyebrow="Brand journal" title="Stories" description="Manage the story that introduces SHABA and its Burundian roots."/><div className="grid gap-5 xl:grid-cols-[1.2fr_.8fr]"><article className="overflow-hidden rounded-2xl border border-[#17231f]/[.07] bg-white"><div className="grid md:grid-cols-[.8fr_1.2fr]"><div className="min-h-64 bg-[#e6e2d9]">{story.image && <img src={story.image} alt={story.title} className="h-full min-h-64 w-full object-cover"/>}</div><div className="flex flex-col justify-center p-6 sm:p-8"><p className="text-[9px] font-bold uppercase tracking-[.18em] text-[#8a744f]">{story.eyebrow}</p><h3 className="mt-3 font-serif text-3xl leading-tight">{story.title}</h3><p className="mt-4 line-clamp-4 text-sm leading-6 text-[#17231f]/60">{story.intro}</p><div className="mt-6 flex gap-3"><PrimaryButton onClick={() => setDetail({ type: "story" })}>View story details</PrimaryButton><button onClick={() => { setStoryDraft({ ...story }); setEditor("story"); }} className="rounded-xl border border-[#17231f]/10 px-4 py-2.5 text-xs font-bold">Edit story</button></div></div></div></article><section className="admin-story-analytics"><div className="flex items-start justify-between gap-3"><div><p className="admin-section-kicker">Story analytics</p><h3 className="mt-1 text-lg font-bold">Page views</h3></div><select aria-label="Story reporting period" value={period} onChange={(event) => setPeriod(Number(event.target.value) as 7 | 30 | 90)} className="admin-filter !min-w-0"><option value={7}>7 days</option><option value={30}>30 days</option><option value={90}>90 days</option></select></div><strong className="admin-story-view-count">{pageViews("/story").toLocaleString()}</strong><p className="admin-story-analytics-note">Visits to <span>/story</span> in the selected {period}-day window.</p><button onClick={() => setDetail({ type: "story" })} className="admin-table-action mt-5">Open story details <AdminIcon name="arrow" size={14}/></button></section></div></section>}

          {!detail && tab === "team" && access?.isOwner && <section><PageHeading eyebrow="Access control" title="Team" description="Manage access and review each teammate's activity."/><div className="admin-team-banner"><div><span className="admin-team-banner-icon"><AdminIcon name="team" size={18}/></span><div><p className="admin-section-kicker">Team workspace</p><p className="mt-1 text-sm font-semibold">Member activity is limited to actions recorded in the admin system.</p></div></div><PrimaryButton onClick={() => openTeamEditor()}>Invite teammate</PrimaryButton></div><Toolbar search={search} setSearch={setSearch} count={`${filteredTeam.length} members`} action={<><select aria-label="Filter team by role" value={teamRoleFilter} onChange={(event) => setTeamRoleFilter(event.target.value)} className="admin-filter"><option value="all">All roles</option>{(["employee", "order_manager", "catalog_manager", "content_manager", "analyst", "custom"] as const).map((role) => <option key={role} value={role}>{teamRoleLabel(role)}</option>)}</select><select aria-label="Filter team by status" value={teamStatusFilter} onChange={(event) => setTeamStatusFilter(event.target.value)} className="admin-filter"><option value="all">All statuses</option><option value="active">Active</option><option value="invited">Invited</option></select></>}/><div className="admin-table-card"><div className="overflow-x-auto"><table className="admin-data-table min-w-[740px]"><thead><tr><th>Team member</th><th>Role</th><th>Access</th><th>Status</th><th>Actions</th></tr></thead><tbody>{filteredTeam.map((member) => <tr key={member.email}><td><button className="admin-table-primary" onClick={() => setDetail({ type: "team-member", id: member.email })}>{member.email}<span>View access & activity</span></button></td><td><Status value={teamRoleLabel(member.role)}/></td><td><span className="admin-access-count">{member.permissions.length} permissions</span></td><td><Status value={member.status}/></td><td><div className="admin-row-actions"><button className="admin-table-action" onClick={() => setDetail({ type: "team-member", id: member.email })}>Details <AdminIcon name="arrow" size={13}/></button><button className="admin-table-action" onClick={() => openTeamEditor(member)}>Edit</button><button className="admin-table-action admin-action-danger" onClick={() => void removeTeamMember(member.email)}>Remove</button></div></td></tr>)}</tbody></table></div>{filteredTeam.length === 0 && <Empty title="No teammates match these filters" text={team.length ? "Adjust your search or role/status filters." : "Invite a trusted teammate and choose their admin role."}/>}</div></section>}

          {!detail && tab === "accounting" && (access?.isOwner || can("analytics.read") || can("accounting.read")) && <AccountingPanel expenses={expenses} orders={orders} products={products} insights={insights} period={period} onPeriodChange={setPeriod} analyticsError={insightsError} onRetryAnalytics={() => void refreshInsights()} canViewFinance={Boolean(access?.isOwner || can("accounting.read"))}/>}
          {!detail && tab === "expenses" && (access?.isOwner || can("accounting.read")) && <ExpensesPanel expenses={expenseLedger} orders={orders} products={products} canManage={can("accounting.manage")} busy={busy} onSave={saveExpense} onDelete={deleteExpense}/>}
          {!detail && tab === "payroll" && access?.isOwner && <PayrollPanel settings={payrollSettings} members={team} summaries={payrollSummaries} busy={busy} onSaveDefault={savePayrollSettings} onSaveMemberRate={saveMemberCommission} onRecordPayout={recordEmployeePayout}/>}
          {!detail && tab === "my-earnings" && access?.role === "employee" && <EarningsPanel earnings={earnings} busy={busy && !earnings}/>}
          {!detail && tab === "settings" && access && <SettingsPanel isOwner={access.isOwner} settings={payrollSettings} accountSettings={accountSettings} busy={busy} onSaveDefault={savePayrollSettings} onSaveAccountSettings={saveAccountSettings} onChangePassword={changePassword}/>}
          {detail && <section>
            <button type="button" onClick={() => setDetail(null)} className="mb-5 inline-flex items-center gap-2 text-xs font-bold text-[#8a744f]">← {t("Back to")} {t(nav.find(([id]) => id === tab)?.[1] ?? "Overview")}</button>
            {selectedOrder && <DetailShell eyebrow="Order details" title={`Order #${selectedOrder.id.slice(0, 8)}`} description={`${t("Placed")} ${new Date(selectedOrder.createdAt).toLocaleString()} · ${selectedOrder.total}`} action={can("orders.manage") ? <div className="flex gap-2"><button type="button" onClick={() => openOrder(selectedOrder)} className="admin-table-action">{t("Edit all order details")}</button><button type="button" onClick={() => void deleteOrder(selectedOrder.id)} className="admin-table-action">{t("Delete order")}</button></div> : <Status value={selectedOrder.status}/> }>
              <div className="grid gap-5 lg:grid-cols-[1.2fr_.8fr]"><Panel title="Items in this order">{selectedOrder.items.map((item, index) => <div key={`${item.name}-${index}`} className="flex items-center justify-between border-b border-[#17231f]/[.06] py-3"><span><b className="block text-sm">{item.name}</b><span className="text-xs text-[#17231f]/50">{item.size ? `${t("Size")} ${item.size} · ` : ""}{t("Quantity")}: {item.quantity}</span></span><b className="text-xs">{item.price}</b></div>)}</Panel><Panel title="Customer & delivery"><Info label="Name" value={selectedOrder.customer?.name || "-"}/><Info label="Phone" value={selectedOrder.customer?.phone || "-"}/><Info label="Fulfillment" value={selectedOrder.customer?.fulfillment || "-"}/><Info label="Area" value={selectedOrder.customer?.area || "-"}/><Info label="Order note" value={selectedOrder.customer?.note || "-"}/></Panel></div>
            </DetailShell>}
            {selectedCustomer && <DetailShell eyebrow="Customer profile" title={selectedCustomer.name} description={selectedCustomer.phone || "Customer details from order history"}><div className="grid gap-4 sm:grid-cols-3"><Metric label="Confirmed revenue" value={money(selectedCustomer.value)} hint="Confirmed orders only" icon="revenue"/><Metric label="Confirmed orders" value={String(selectedCustomer.confirmedOrders)} hint={`${selectedCustomer.orders.length} orders`} icon="orders"/><Metric label="Average confirmed order" value={money(selectedCustomer.value / Math.max(1, selectedCustomer.confirmedOrders))} hint="Confirmed basket value" icon="dashboard"/></div><Panel title="Order history" className="mt-5">{selectedCustomer.orders.map((order) => <button key={order.id} type="button" onClick={() => { setTab("orders"); setDetail({ type: "order", id: order.id }); }} className="flex w-full items-center justify-between border-b border-[#17231f]/[.06] py-3 text-left"><span>#{order.id.slice(0, 8)} · {new Date(order.createdAt).toLocaleDateString()}</span><span>{order.total} · <Status value={order.status}/></span></button>)}</Panel></DetailShell>}
            {selectedProduct && <DetailShell eyebrow="Product analytics" title={selectedProduct.name} description={`${selectedProduct.category} · ${selectedProduct.price}`} action={can("products.manage") ? <button type="button" onClick={() => openProduct(selectedProduct)} className="admin-table-action">{t("Edit product")}</button> : undefined}><div className="grid gap-5 lg:grid-cols-[.8fr_1.2fr]"><Panel title="Product information"><Info label="Category" value={selectedProduct.category}/><Info label="Price" value={selectedProduct.price}/><Info label="Inventory" value={String(selectedProduct.inventory ?? 0)}/><Info label="Sizes" value={normalizeProductSizes(selectedProduct.sizes).join(", ")}/><Info label="Visibility" value={selectedProduct.published !== false ? "Published" : "Draft"}/></Panel><Panel title="Description"><p className="text-sm leading-7 text-[#17231f]/60">{selectedProduct.description || "No product description has been added."}</p><img src={selectedProduct.image} alt={selectedProduct.name} className="mt-4 max-h-72 w-full rounded-xl object-cover"/></Panel></div></DetailShell>}
            {selectedCategory && <DetailShell eyebrow="Collection analytics" title={selectedCategory.name} description="Product performance associated with this category."><Panel title="Products in this category">{products.filter((product) => product.category === selectedCategory.name).map((product) => <button key={product.slug} type="button" onClick={() => { setTab("products"); setDetail({ type: "product", id: product.slug }); }} className="flex w-full items-center justify-between border-b border-[#17231f]/[.06] py-3 text-left"><span>{product.name}</span><span>{product.price}</span></button>)}</Panel>{can("products.manage") && <button type="button" onClick={() => void deleteCategory(selectedCategory.slug)} className="mt-5 rounded-xl border border-red-200 px-4 py-3 text-xs font-bold text-red-700">{t("Delete category")}</button>}</DetailShell>}
            {selectedMedia && <DetailShell eyebrow="Homepage content analytics" title={selectedMedia.title || "Untitled content"} description={siteMediaSections.find((section) => section.value === selectedMedia.section)?.label ?? selectedMedia.section} action={<button type="button" onClick={() => openMedia(selectedMedia)} className="admin-table-action">{t("Edit content")}</button>}><div className="grid gap-5 lg:grid-cols-2"><Panel title="Media information"><Info label="Section" value={selectedMedia.section}/><Info label="Link" value={selectedMedia.href}/><Info label="Alt text" value={selectedMedia.alt}/></Panel>{selectedMedia.image && <img src={selectedMedia.image} alt={selectedMedia.alt} className="max-h-80 w-full rounded-xl object-cover"/>}</div><button type="button" onClick={() => void deleteMedia(selectedMedia.id)} className="mt-5 rounded-xl border border-red-200 px-4 py-3 text-xs font-bold text-red-700">{t("Remove content")}</button></DetailShell>}
            {selectedTeamMember && <DetailShell eyebrow="Team member" title={selectedTeamMember.email} description={`${teamRoleLabel(selectedTeamMember.role)} · ${selectedTeamMember.status}`} action={<div className="flex gap-2"><button type="button" onClick={() => openTeamEditor(selectedTeamMember)} className="admin-table-action">{t("Edit access")}</button><button type="button" onClick={() => void removeTeamMember(selectedTeamMember.email)} className="admin-table-action">{t("Remove member")}</button></div>}><Panel title="Assigned permissions"><div className="flex flex-wrap gap-2">{selectedTeamMember.permissions.map((permission) => <span key={permission} className="rounded-full bg-[#f1f3ef] px-3 py-2 text-xs">{permission.replace(".", " · ")}</span>)}{!selectedTeamMember.permissions.length && <span>{t("No permissions assigned")}</span>}</div></Panel><Panel title="Recent panel activity" className="mt-5">{teamActivityBusy ? <p>{t("Loading activity...")}</p> : teamActivity.length ? teamActivity.map((activity) => <p key={activity.id} className="border-b border-[#17231f]/[.06] py-2 text-sm">{activity.action} · {activity.summary} · {new Date(activity.createdAt).toLocaleString()}</p>) : <p>{t("No recorded actions yet.")}</p>}</Panel></DetailShell>}
            {detail.type === "story" && <DetailShell eyebrow="Brand journal" title={story.title} description={story.intro} action={<button type="button" onClick={() => { setStoryDraft({ ...story }); setEditor("story"); }} className="admin-table-action">{t("Edit story")}</button>}><Panel title="Story details"><p>{story.secondaryTitle}</p><p className="mt-2 text-sm text-[#17231f]/60">{story.secondaryCopy}</p><p className="mt-3 text-sm text-[#17231f]/60">{story.futureCopy}</p></Panel></DetailShell>}
          </section>}
          </>}
        </div>
      </main>

      {editor && can("products.manage") && <Modal title={editor === "category" ? "Add category" : editor === "product" ? "Product" : editor === "media" ? "Homepage content" : "Story"} onClose={() => setEditor(null)}>
        <>
        {editor === "product" && productDraft && <form onSubmit={saveProduct} className="space-y-1"><div className="grid gap-x-4 sm:grid-cols-2"><Field label="Product name"><input required className="admin-input" value={productDraft.name} onChange={(e) => setProductDraft({ ...productDraft, name: e.target.value })}/></Field><Field label="URL slug"><input required className="admin-input" value={productDraft.slug} onChange={(e) => setProductDraft({ ...productDraft, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })}/></Field><Field label="Category"><select required className="admin-input" value={productDraft.category} onChange={(e) => setProductDraft({ ...productDraft, category: e.target.value })}><option value="">Select category</option>{categories.map((category) => <option key={category.slug}>{category.name}</option>)}</select></Field><Field label="Price"><input required className="admin-input" value={productDraft.price} onChange={(e) => setProductDraft({ ...productDraft, price: e.target.value })} placeholder="e.g. 85,000 BIF"/></Field><Field label="Cost price"><input required className="admin-input" value={productDraft.costPrice} onChange={(e) => setProductDraft({ ...productDraft, costPrice: e.target.value })} placeholder="e.g. 50,000 BIF"/></Field><Field label="Inventory"><input type="number" min="0" className="admin-input" value={productDraft.inventory ?? 0} onChange={(e) => setProductDraft({ ...productDraft, inventory: Number(e.target.value) })}/></Field><Field label="Audience"><select className="admin-input" value={productDraft.audience.length === 2 ? "Both" : productDraft.audience[0]} onChange={(e) => setProductDraft({ ...productDraft, audience: e.target.value === "Both" ? ["Women", "Men"] : [e.target.value] })}><option>Both</option><option>Women</option><option>Men</option></select></Field></div><Field label="Sizes"><input className="admin-input" value={sizes} onChange={(e) => setSizes(e.target.value)} placeholder="S, M, L"/></Field><Field label="Description"><textarea className="admin-input min-h-24" value={productDraft.description} onChange={(e) => setProductDraft({ ...productDraft, description: e.target.value })}/></Field><Field label="Cover image URL"><input className="admin-input" value={productDraft.image} onChange={(e) => setProductDraft({ ...productDraft, image: e.target.value })} placeholder="https://..."/></Field><Field label="Upload cover image"><input type="file" accept="image/*" className="mt-2 block w-full text-xs" onChange={(e) => { const file = e.target.files?.[0]; if (file) void uploadImage(file, (url) => setProductDraft((current) => current ? { ...current, image: url } : current)); }}/></Field>{productDraft.image && <img src={productDraft.image} alt="Product preview" className="mt-4 h-40 w-full rounded-xl object-cover"/>}<label className="mt-4 flex items-center gap-3 rounded-xl bg-[#f4f5f2] p-3 text-xs font-semibold"><input type="checkbox" checked={productDraft.published !== false} onChange={(e) => setProductDraft({ ...productDraft, published: e.target.checked })}/> Published on storefront</label><ModalActions busy={busy} onCancel={() => setEditor(null)} submit="Save product"/></form>}
        {editor === "media" && <form onSubmit={saveMedia}><Field label="Placement"><select value={mediaDraft.section} onChange={(e) => setMediaDraft({ ...mediaDraft, section: e.target.value as SiteMediaItem["section"] })} className="admin-input">{siteMediaSections.map((section) => <option key={section.value} value={section.value}>{section.label}</option>)}</select></Field><Field label="Title"><input className="admin-input" value={mediaDraft.title} onChange={(e) => setMediaDraft({ ...mediaDraft, title: e.target.value })}/></Field><Field label="Subtitle"><input className="admin-input" value={mediaDraft.subtitle} onChange={(e) => setMediaDraft({ ...mediaDraft, subtitle: e.target.value })}/></Field><Field label="Image URL"><input className="admin-input" value={mediaDraft.image} onChange={(e) => setMediaDraft({ ...mediaDraft, image: e.target.value })} placeholder="https://..."/></Field><Field label="Upload image"><input type="file" accept="image/*" className="mt-2 block w-full text-xs" onChange={(e) => { const file = e.target.files?.[0]; if (file) void uploadImage(file, (url) => setMediaDraft((current) => ({ ...current, image: url }))); }}/></Field><Field label="Alt text"><input className="admin-input" value={mediaDraft.alt} onChange={(e) => setMediaDraft({ ...mediaDraft, alt: e.target.value })}/></Field><Field label="Link destination"><input className="admin-input" value={mediaDraft.href} onChange={(e) => setMediaDraft({ ...mediaDraft, href: e.target.value })} placeholder="/shop"/></Field>{mediaDraft.image && <img src={mediaDraft.image} alt="Content preview" className="mt-4 h-44 w-full rounded-xl object-cover"/>}<ModalActions busy={busy} onCancel={() => setEditor(null)} submit="Publish content"/></form>}
        {editor === "story" && <form onSubmit={saveStory} className="grid gap-x-4 sm:grid-cols-2"><Field label="Eyebrow"><input className="admin-input" value={storyDraft.eyebrow} onChange={(e) => setStoryDraft({ ...storyDraft, eyebrow: e.target.value })}/></Field><Field label="Title"><input className="admin-input" value={storyDraft.title} onChange={(e) => setStoryDraft({ ...storyDraft, title: e.target.value })}/></Field><div className="sm:col-span-2"><Field label="Introduction"><textarea className="admin-input min-h-24" value={storyDraft.intro} onChange={(e) => setStoryDraft({ ...storyDraft, intro: e.target.value })}/></Field></div><div className="sm:col-span-2"><Field label="Story image URL"><input className="admin-input" value={storyDraft.image} onChange={(e) => setStoryDraft({ ...storyDraft, image: e.target.value })}/></Field><Field label="Upload story image"><input type="file" accept="image/*" className="mt-2 block w-full text-xs" onChange={(e) => { const file = e.target.files?.[0]; if (file) void uploadImage(file, (url) => setStoryDraft((current) => ({ ...current, image: url }))); }}/></Field></div><Field label="Section title"><input className="admin-input" value={storyDraft.secondaryTitle} onChange={(e) => setStoryDraft({ ...storyDraft, secondaryTitle: e.target.value })}/></Field><Field label="Values heading"><input className="admin-input" value={storyDraft.valuesTitle} onChange={(e) => setStoryDraft({ ...storyDraft, valuesTitle: e.target.value })}/></Field><div className="sm:col-span-2"><Field label="Section copy"><textarea className="admin-input min-h-24" value={storyDraft.secondaryCopy} onChange={(e) => setStoryDraft({ ...storyDraft, secondaryCopy: e.target.value })}/></Field><Field label="Additional section copy"><textarea className="admin-input min-h-20" value={storyDraft.secondaryCopyTwo} onChange={(e) => setStoryDraft({ ...storyDraft, secondaryCopyTwo: e.target.value })}/></Field></div><Field label="Future title"><input className="admin-input" value={storyDraft.futureTitle} onChange={(e) => setStoryDraft({ ...storyDraft, futureTitle: e.target.value })}/></Field><Field label="Future copy"><textarea className="admin-input min-h-24" value={storyDraft.futureCopy} onChange={(e) => setStoryDraft({ ...storyDraft, futureCopy: e.target.value })}/></Field><div className="sm:col-span-2"><ModalActions busy={busy} onCancel={() => setEditor(null)} submit="Publish story"/></div></form>}
        {editor === "category" && <form onSubmit={saveCategory}><Field label="Category name"><input autoFocus required className="admin-input" value={categoryDraft} onChange={(e) => setCategoryDraft(e.target.value)} placeholder="e.g. Leather goods"/></Field><ModalActions busy={busy} onCancel={() => setEditor(null)} submit="Create category"/></form>}
        </>
      </Modal>}
      <AdminUploadEditors productOpen={productEditorOpen} mediaOpen={mediaEditorOpen} storyOpen={storyEditorOpen} product={productDraft} setProduct={setProductDraft} media={mediaDraft} mediaIsNew={!mediaDraft.id} setMedia={setMediaDraft} story={storyDraft} setStory={setStoryDraft} sizes={sizes} setSizes={setSizes} categories={categories} originalSlug={originalSlug} busy={busy} onCloseProduct={() => setProductEditorOpen(false)} onCloseMedia={() => setMediaEditorOpen(false)} onCloseStory={() => setStoryEditorOpen(false)} onSaveProduct={saveProduct} onSaveMedia={saveMedia} onSaveStory={saveStory} onUploadImage={uploadImage} onUploadVideo={uploadVideo}/>
      <OrderEditorModal order={orderEditorOpen ? orderDraft : null} products={products} assignees={assignees} busy={busy} onClose={() => setOrderEditorOpen(false)} onChange={setOrderDraft} onSave={saveOrder} onUploadImage={uploadImage}/>
      {teamEditorOpen && <TeamEditorModal email={teamEmail} password={teamPassword} role={teamRole} permissions={teamPermissions} editing={Boolean(editingTeamEmail)} busy={busy} onEmailChange={setTeamEmail} onPasswordChange={setTeamPassword} onRoleChange={setTeamRole} onPermissionsChange={setTeamPermissions} commissionRateBif={teamCommissionRate} onCommissionRateChange={setTeamCommissionRate} onClose={() => { setTeamPassword(""); setTeamEditorOpen(false); }} onSave={saveTeamMember}/>}
    </div>
  );
}

function Status({ value }: { value: string }) { const normalized = value.toLowerCase(); const tone = normalized === "completed" || normalized === "active" || normalized === "published" ? "admin-status-success" : normalized === "cancelled" || normalized === "revoked" || normalized === "draft" ? "admin-status-muted" : normalized === "new" || normalized === "invited" ? "admin-status-attention" : "admin-status-progress"; return <span className={`admin-status ${tone}`}>{value}</span>; }
function PageHeading({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) { const { t } = useLanguage(); return <div className="mb-6"><p className="text-[9px] font-bold uppercase tracking-[.18em] text-[#8a744f]">{t(eyebrow)}</p><h2 className="mt-2 text-3xl font-bold tracking-tight">{t(title)}</h2><p className="mt-2 text-sm text-[#17231f]/55">{t(description)}</p></div>; }
function Toolbar({ count, action, search, setSearch }: { count: string; action?: ReactNode; search?: string; setSearch?: (value: string) => void }) { const { t } = useLanguage(); return <div className="admin-toolbar">{setSearch && <label className="admin-search-wrap"><AdminIcon name="search" size={16}/><input aria-label={t("Search this page")} value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("Search this page...")} className="admin-search"/>{search && <button type="button" aria-label={t("Clear search")} onClick={() => setSearch("")}><AdminIcon name="close" size={15}/></button>}</label>}<p className="admin-result-count">{count}</p>{action && <div className="admin-toolbar-actions">{action}</div>}</div>; }
function Field({ label, children }: { label: string; children: ReactNode }) { const { t } = useLanguage(); return <label className="mt-4 block text-[9px] font-bold uppercase tracking-[.13em] text-[#17231f]/65">{t(label)}<span className="block">{children}</span></label>; }
function Metric({ label, value, hint, icon }: { label: string; value: string; hint?: string; icon?: string }) { const { t } = useLanguage(); const icons: Record<string, AdminIconName> = { revenue: "revenue", accounting: "accounting", customers: "customers", products: "products", orders: "orders", plus: "plus", categories: "categories", homepage: "homepage", team: "team", dashboard: "dashboard" }; return <article className="admin-metric-card"><span className="admin-metric-icon"><AdminIcon name={icons[icon ?? ""] ?? "dashboard"} size={19}/></span><div className="min-w-0"><p className="admin-metric-label">{t(label)}</p><p className="admin-metric-value">{value}</p>{hint && <p className="admin-metric-hint">{t(hint)}</p>}</div></article>; }
function DarkMetric({ label, value, hint }: { label: string; value: string; hint?: string }) { const { t } = useLanguage(); return <div className="rounded-xl bg-[#17231f] p-4 text-center text-sm"><p className="text-xs font-semibold text-[#d4b05c]">{t(label)}</p><p className="mt-1 text-lg font-bold text-white">{value}</p>{hint && <p className="mt-1 text-xs text-white/60">{t(hint)}</p>}</div>; }
function Funnel({ label, value, max }: { label: string; value: number; max: number }) {
  const percentage = Math.min(100, (value / max) * 100);
  return (
    <div className="admin-funnel-step">
      <div className="admin-funnel-track">
        <div
          className="admin-funnel-progress"
          style={{ width: `${percentage}%`, opacity: percentage > 0 ? 1 : 0 }}
        />
      </div>
      <p><span>{label}</span><strong>{value.toLocaleString()}</strong></p>
    </div>
  );
}
function Empty({ title, text }: { title: string; text: string }) { const { t } = useLanguage(); return <div className="rounded-2xl border border-dashed border-[#17231f]/15 bg-white px-5 py-14 text-center"><h3 className="font-bold">{t(title)}</h3><p className="mt-2 text-sm text-[#17231f]/45">{t(text)}</p></div>; }
function PrimaryButton({ children, onClick }: { children: ReactNode; onClick: () => void }) { const { t } = useLanguage(); return <button onClick={onClick} className="inline-flex items-center gap-2 rounded-xl bg-[#10261f] px-4 py-3 text-xs font-bold text-white transition hover:bg-[#284c3f]"><AdminIcon name="plus" size={15}/>{typeof children === "string" ? t(children) : children}</button>; }
function QuickAction({ title, subtitle, onClick }: { title: string; subtitle: string; onClick: () => void }) { const { t } = useLanguage(); return <button onClick={onClick} className="flex items-center justify-between rounded-2xl border border-[#17231f]/[.07] bg-white p-4 text-left transition hover:border-[#d4b05c]/60"><span><b className="block text-xs">{t(title)}</b><span className="mt-1 block text-[10px] text-[#17231f]/45">{t(subtitle)}</span></span><AdminIcon name="arrow" size={16} className="text-[#8a744f]"/></button>; }
function Panel({ title, children, className = "" }: { title: string; children: ReactNode; className?: string }) { const { t } = useLanguage(); return <section className={`rounded-2xl border border-[#17231f]/[.07] bg-white p-5 sm:p-6 ${className}`}><h3 className="mb-3 text-sm font-bold">{t(title)}</h3>{children}</section>; }
function Info({ label, value }: { label: string; value: string }) { const { t } = useLanguage(); return <div className="border-b border-[#17231f]/[.06] py-3 last:border-0"><p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#17231f]/40">{t(label)}</p><p className="mt-1 text-sm">{value}</p></div>; }
function DetailShell({ eyebrow, title, description, action, children }: { eyebrow: string; title: string; description: string; action?: ReactNode; children: ReactNode }) { const { t } = useLanguage(); return <div><div className="mb-6 flex flex-wrap items-end justify-between gap-4"><div><p className="text-[9px] font-bold uppercase tracking-[.18em] text-[#8a744f]">{t(eyebrow)}</p><h2 className="mt-2 text-3xl font-bold tracking-tight">{t(title)}</h2><p className="mt-2 text-sm text-[#17231f]/55">{t(description)}</p></div>{action}</div>{children}</div>; }
function CategoryStats({ products, insights }: { products: Product[]; insights: StoreInsights | null }) { const views = products.reduce((sum, product) => sum + (insights?.topProducts.find((item) => item.slug === product.slug)?.views ?? 0), 0); const adds = products.reduce((sum, product) => sum + (insights?.topProducts.find((item) => item.slug === product.slug)?.adds ?? 0), 0); return <div className="grid gap-4 sm:grid-cols-3"><Metric label="Products" value={String(products.length)} hint="In this category" icon="categories"/><Metric label="Product views" value={String(views)} hint={`Last ${insights?.periodDays ?? 30} days`} icon="dashboard"/><Metric label="Added to bag" value={String(adds)} hint={`Last ${insights?.periodDays ?? 30} days`} icon="plus"/></div>; }
function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) { const { t } = useLanguage(); return <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#10261f]/55 p-3 backdrop-blur-sm sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><section role="dialog" aria-modal="true" aria-label={t(title)} className="max-h-[94vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-[#fbfbf8] shadow-2xl"><header className="sticky top-0 z-10 flex items-center justify-between border-b border-[#17231f]/[.08] bg-[#fbfbf8]/95 px-5 py-4 backdrop-blur sm:px-7"><div><h2 className="mt-1 text-lg font-bold">{t(title)}</h2></div><button onClick={onClose} aria-label={t("Close")} className="grid size-9 place-items-center rounded-full bg-[#f0efe9] text-xl"><AdminIcon name="close" size={16}/></button></header><div className="p-5 sm:p-7">{children}</div></section></div>; }
function ModalActions({ onCancel, submit, busy }: { onCancel: () => void; submit: string; busy: boolean }) { const { t } = useLanguage(); return <div className="mt-7 flex justify-end gap-3 border-t border-[#17231f]/[.07] pt-5"><button type="button" onClick={onCancel} className="rounded-xl border border-[#17231f]/10 px-4 py-3 text-xs font-bold">{t("Cancel")}</button><button disabled={busy} className="rounded-xl bg-[#10261f] px-5 py-3 text-xs font-bold text-white disabled:opacity-50">{busy ? t("Saving...") : t(submit)}</button></div>; }

















