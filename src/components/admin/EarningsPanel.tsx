import type { EmployeeEarnings } from "../../lib/api";
import AdminIcon from "./AdminIcon";

type Props = { earnings: EmployeeEarnings | null; busy: boolean };
const bif = (value: number) => `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value)} BIF`;

export default function EarningsPanel({ earnings, busy }: Props) {
  return <section className="space-y-5">
    <header><p className="text-[9px] font-bold uppercase tracking-[.18em] text-[#8a744f]">Your team account</p><h2 className="mt-2 text-3xl font-bold tracking-tight">My earnings</h2><p className="mt-2 text-sm text-[#17231f]/55">Commission is calculated per pair sold on confirmed orders assigned to you. Cancelled orders are excluded.</p></header>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <Metric label="Earned commission" value={busy && !earnings ? "..." : bif(earnings?.earnedBif ?? 0)} hint="Confirmed orders only" icon="revenue"/><Metric label="Paid commission" value={busy && !earnings ? "..." : bif(earnings?.paidBif ?? 0)} hint="Recorded payouts" icon="accounting"/><Metric label="Remaining balance" value={busy && !earnings ? "..." : bif(earnings?.remainingBif ?? 0)} hint="Not yet paid" icon="revenue"/>
      <Metric label="Confirmed orders" value={busy && !earnings ? "..." : String(earnings?.confirmedOrders ?? 0)} hint="Assigned to your account" icon="orders"/>
      <Metric label="Pairs sold" value={busy && !earnings ? "..." : String(earnings?.confirmedPieces ?? 0)} hint={`${earnings?.confirmedOrders ?? 0} assigned orders`} icon="orders"/>
      <Metric label="Your rate" value={busy && !earnings ? "..." : bif(earnings?.commissionRateBif ?? 0)} hint="Per pair sold" icon="accounting"/>
    </div>
    <section className="overflow-hidden rounded-2xl border border-[#17231f]/[.07] bg-white"><div className="border-b border-[#17231f]/[.06] p-5"><p className="text-[9px] font-bold uppercase tracking-[.15em] text-[#8a744f]">Earnings history</p><h3 className="mt-1 font-bold">Your assigned orders</h3></div>{busy ? <p className="p-8 text-center text-xs text-[#17231f]/50">Loading your earnings...</p> : earnings?.orders.length ? <div className="divide-y divide-[#17231f]/[.06]">{earnings.orders.map((order) => <article key={order.orderId} className="flex items-center gap-3 p-4 sm:px-5"><span className="grid size-9 place-items-center rounded-xl bg-[#f1f3ef] text-[#10261f]"><AdminIcon name="orders" size={16}/></span><div className="min-w-0 flex-1"><strong className="block text-xs">Order #{order.orderId.slice(0, 8)}</strong><span className="mt-1 block text-[10px] capitalize text-[#17231f]/50">{order.pieces} pairs - {order.status} - {new Date(order.date).toLocaleDateString()}</span></div><strong className="text-xs">{bif(order.commissionBif)}</strong></article>)}</div> : <p className="p-8 text-center text-xs text-[#17231f]/50">No confirmed orders have been assigned to your account yet.</p>}</section>
<section className="overflow-hidden rounded-2xl border border-[#17231f]/[.07] bg-white"><div className="border-b border-[#17231f]/[.06] p-5"><p className="text-[9px] font-bold uppercase tracking-[.15em] text-[#8a744f]">Payout history</p><h3 className="mt-1 font-bold">Payments recorded by the owner</h3></div>{earnings?.payouts?.length ? <div className="divide-y divide-[#17231f]/[.06]">{earnings.payouts.map((payout) => <article key={payout.id} className="flex items-center gap-3 p-4 sm:px-5"><span className="grid size-9 place-items-center rounded-xl bg-[#f1f3ef] text-[#10261f]"><AdminIcon name="accounting" size={16}/></span><div className="min-w-0 flex-1"><strong className="block text-xs">{bif(payout.amountBif)}</strong><span className="mt-1 block text-[10px] text-[#17231f]/50">{new Date(payout.paidAt).toLocaleString()} - {payout.note || "No payout note"}</span></div></article>)}</div> : <p className="p-8 text-center text-xs text-[#17231f]/50">No payouts have been recorded yet.</p>}</section>
    <p className="text-[10px] leading-5 text-[#17231f]/45">Payout balances are calculated from confirmed assigned orders minus recorded payouts.</p>
  </section>;
}

function Metric({ label, value, hint, icon }: { label: string; value: string; hint: string; icon: "revenue" | "orders" | "accounting" }) {
  return <article className="rounded-2xl border border-[#17231f]/[.07] bg-white p-4"><span className="grid size-9 place-items-center rounded-xl bg-[#f4efe2] text-[#8a744f]"><AdminIcon name={icon} size={17}/></span><p className="mt-3 text-[9px] font-bold uppercase tracking-[.12em] text-[#17231f]/50">{label}</p><strong className="mt-1 block text-xl">{value}</strong><small className="mt-1 block text-[10px] text-[#17231f]/45">{hint}</small></article>;
}

