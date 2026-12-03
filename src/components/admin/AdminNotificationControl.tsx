import { useEffect, useState } from "react";
import { adminApi, type AdminNotification } from "../../lib/api";
import AdminIcon, { type AdminIconName } from "./AdminIcon";

export default function AdminNotificationControl() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AdminNotification[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [pushSubscription, setPushSubscription] = useState<PushSubscription | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushSupported, setPushSupported] = useState(true);
  const load = async (quiet = false) => {
    if (!quiet) setLoading(true);
    try { setItems(await adminApi.notifications()); setError(""); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to load notifications"); }
    finally { if (!quiet) setLoading(false); }
  };

  useEffect(() => {
    let active = true;
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      setPushSupported(false);
    } else {
      void (async () => {
        try {
          const config = await adminApi.pushPublicKey();
          if (!active) return;
          setPublicKey(config.publicKey);
          if (!config.publicKey) return;
          const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
          const subscription = await registration.pushManager.getSubscription();
          if (active) setPushSubscription(subscription);
        } catch {
          if (active) setPushSupported(false);
        }
      })();
    }
    void load();
    const interval = window.setInterval(() => { if (document.visibilityState === "visible") void load(true); }, 20_000);
    const refresh = () => { if (document.visibilityState === "visible") void load(true); };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => { active = false; window.clearInterval(interval); window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", refresh); };
  }, []);

  const markRead = async (id: string) => {
    setBusyId(id); setError("");
    try { await adminApi.markNotificationRead(id); setItems((current) => current.map((item) => item.id === id ? { ...item, read: true } : item)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to mark notification as read"); }
    finally { setBusyId(null); }
  };
  const markAllRead = async () => {
    const unreadItems = items.filter((item) => !item.read);
    if (!unreadItems.length) return;
    setBusyId("all"); setError("");
    try {
      await Promise.all(unreadItems.map((item) => adminApi.markNotificationRead(item.id)));
      setItems((current) => current.map((item) => ({ ...item, read: true })));
    } catch (cause) {
      await load(true);
      setError(cause instanceof Error ? cause.message : "Some notifications could not be marked as read");
    } finally { setBusyId(null); }
  };
  const togglePhoneAlerts = async () => {
    setPushBusy(true); setError("");
    try {
      const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      if (pushSubscription) {
        await adminApi.deletePushSubscription(pushSubscription.endpoint);
        await pushSubscription.unsubscribe();
        setPushSubscription(null);
      } else {
        if (!publicKey) throw new Error("Phone alerts are not configured on the server.");
        const permission = await Notification.requestPermission();
        if (permission !== "granted") throw new Error("Allow notifications in your browser settings to enable phone alerts.");
        const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decodeVapidKey(publicKey) });
        await adminApi.savePushSubscription(subscription.toJSON());
        setPushSubscription(subscription);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update phone alerts");
    } finally { setPushBusy(false); }
  };
  const unread = items.filter((item) => !item.read).length;
  const icons: Record<AdminNotification["category"], AdminIconName> = {
    orders: "orders", products: "products", content: "homepage", team: "team", accounting: "accounting",
  };
  const iconFor = (category: AdminNotification["category"]): AdminIconName => icons[category];

  return <div className="relative">
    <button type="button" onClick={() => { const next = !open; setOpen(next); if (next) void load(true); }} aria-label={`Open notifications${unread ? `, ${unread} unread` : ""}`} aria-expanded={open} aria-haspopup="dialog" className="admin-notification-button"><AdminIcon name="bell" size={16}/><span className="hidden sm:inline">Notifications</span>{unread > 0 && <span className="admin-notification-count">{unread > 99 ? "99+" : unread}</span>}</button>
    {open && <div className="admin-notification-panel" role="dialog" aria-label="Notifications"><div className="flex items-center justify-between border-b border-[#17231f]/[.07] px-4 py-3"><div><p className="text-[9px] font-bold uppercase tracking-[.16em] text-[#8a744f]">Activity</p><h3 className="mt-1 text-sm font-bold">Notifications</h3></div><div className="flex items-center gap-2">{unread > 0 && <button type="button" disabled={busyId === "all"} onClick={() => void markAllRead()} className="text-[10px] font-bold text-[#557362] disabled:opacity-50">{busyId === "all" ? "Saving..." : "Mark all read"}</button>}<button type="button" onClick={() => setOpen(false)} aria-label="Close notifications" className="grid size-8 place-items-center rounded-full bg-[#f1f0eb]"><AdminIcon name="close" size={15}/></button></div></div><div className="max-h-[24rem] overflow-y-auto p-2">{error && <p role="alert" className="admin-notification-error">{error}<button type="button" onClick={() => void load()} className="ml-2 font-bold underline">Retry</button></p>}{loading && !items.length ? <div className="px-4 py-10 text-center text-xs text-[#17231f]/50">Loading activity...</div> : items.length ? items.map((item) => <button key={item.id} type="button" disabled={busyId === item.id || item.read} onClick={() => void markRead(item.id)} className={`admin-notification-item ${item.read ? "is-read" : ""}`}><span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#f1eee5] text-[#8a744f]"><AdminIcon name={iconFor(item.category)} size={16}/></span><span className="min-w-0 flex-1"><b className="block text-xs">{item.title}</b><span className="mt-1 block text-[11px] leading-5 text-[#17231f]/55">{item.body}</span><span className="mt-1 block text-[9px] font-semibold uppercase tracking-[.1em] text-[#17231f]/35">{new Date(item.createdAt).toLocaleString()}</span></span>{!item.read && <span className="mt-2 size-2 shrink-0 rounded-full bg-[#d4b05c]"/>}</button>) : !error && <div className="px-4 py-10 text-center"><p className="text-sm font-bold">You're all caught up</p><p className="mt-1 text-xs text-[#17231f]/45">New order and admin activity will appear here.</p></div>}</div><div className="border-t border-[#17231f]/[.07] p-3"><button type="button" onClick={() => void togglePhoneAlerts()} disabled={pushBusy || !pushSupported || (!publicKey && !pushSubscription)} className="admin-push-toggle" aria-pressed={Boolean(pushSubscription)}><AdminIcon name={pushSubscription ? "check" : "bell"} size={15}/><span>{pushBusy ? "Updating alerts..." : pushSubscription ? "Phone alerts enabled - Turn off" : "Enable phone alerts"}</span></button>{!pushSupported && <p className="mt-2 text-center text-[10px] text-[#17231f]/45">Push alerts are not supported by this browser.</p>}{pushSupported && !publicKey && <p className="mt-2 text-center text-[10px] text-[#17231f]/45">Phone alerts need VAPID keys configured on the server.</p>}</div></div>}
  </div>;
}

function decodeVapidKey(value: string) {
  const padded = value + "=".repeat((4 - value.length % 4) % 4);
  const decoded = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(decoded, (character) => character.charCodeAt(0));
}

