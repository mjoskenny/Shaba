import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { EmployeePayrollSummary, PayrollSettings, TeamMemberRecord } from "../../lib/api";
import ExportCsvButton from "./ExportCsvButton";

type Props = {
  settings: PayrollSettings;
  members: TeamMemberRecord[];
  summaries: EmployeePayrollSummary[];
  busy: boolean;
  onSaveDefault: (settings: PayrollSettings) => Promise<void>;
  onSaveMemberRate: (member: TeamMemberRecord, rate: number) => Promise<void>;
  onRecordPayout: (email: string, amountBif: number, note: string) => Promise<void>;
};

type PayoutDraft = { amount: string; note: string };
const bif = (value: number) => `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value)} BIF`;

export default function PayrollPanel({ settings, members, summaries, busy, onSaveDefault, onSaveMemberRate, onRecordPayout }: Props) {
  const [defaultRate, setDefaultRate] = useState(String(settings.defaultCommissionBif));
  const [rates, setRates] = useState<Record<string, string>>({});
  const [payouts, setPayouts] = useState<Record<string, PayoutDraft>>({});
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const perform = async (action: () => Promise<void>, success: string) => {
    setError(""); setNotice("");
    try { await action(); setNotice(success); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Payroll update failed."); }
  };

  useEffect(() => {
    setDefaultRate(String(settings.defaultCommissionBif));
    setRates(Object.fromEntries(members.map((member) => [member.email, String(member.commissionRateBif ?? settings.defaultCommissionBif)])));
  }, [settings.defaultCommissionBif, members]);

  const safeSummaries = summaries.filter((employee): employee is EmployeePayrollSummary => Boolean(employee && typeof employee.email === "string"));
  const totalEarned = safeSummaries.reduce((sum, employee) => sum + (Number(employee.earnedBif) || 0), 0);
  const totalPaid = safeSummaries.reduce((sum, employee) => sum + (Number(employee.paidBif) || 0), 0);
  const totalDue = safeSummaries.reduce((sum, employee) => sum + (Number(employee.remainingBif) || 0), 0);
  const filtered = useMemo(() => safeSummaries.filter((employee) => {
    const matchesSearch = employee.email.toLowerCase().includes(search.trim().toLowerCase());
    const matchesStatus = statusFilter === "all" || (statusFilter === "owing" ? employee.remainingBif > 0 : employee.remainingBif === 0);
    return matchesSearch && matchesStatus;
  }), [safeSummaries, search, statusFilter]);
  const payoutHistory = safeSummaries.flatMap((employee) => (Array.isArray(employee.payouts) ? employee.payouts : []).filter(Boolean).map((payout) => ({ ...payout, email: employee.email }))).sort((a, b) => String(b.paidAt ?? "").localeCompare(String(a.paidAt ?? "")));
  const commissionRows = safeSummaries.flatMap((employee) => (Array.isArray(employee.orders) ? employee.orders : []).filter(Boolean).map((order) => ({ ...order, email: employee.email }))).sort((a, b) => String(b.date ?? "").localeCompare(String(a.date ?? "")));

  const submitDefault = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const rate = Number(defaultRate);
    if (!Number.isSafeInteger(rate) || rate < 0 || rate > 100_000_000) { setError("Enter a whole-number amount between 0 and 100,000,000 BIF."); return; }
    await perform(() => onSaveDefault({ defaultCommissionBif: rate }), "Default commission rate saved.");
  };
  const submitRate = async (event: FormEvent<HTMLFormElement>, member: TeamMemberRecord) => {
    event.preventDefault();
    const rate = Number(rates[member.email]);
    if (!Number.isSafeInteger(rate) || rate < 0 || rate > 100_000_000) { setError("Each sales associate rate must be a whole-number amount between 0 and 100,000,000 BIF."); return; }
    await perform(() => onSaveMemberRate(member, rate), `Commission rate saved for ${member.email}.`);
  };
  const submitPayout = async (event: FormEvent<HTMLFormElement>, employee: EmployeePayrollSummary) => {
    event.preventDefault();
    const draft = payouts[employee.email] ?? { amount: "", note: "" };
    const amount = Number(draft.amount);
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > employee.remainingBif) { setError(`Enter a payout between 1 and ${bif(employee.remainingBif)} for ${employee.email}.`); return; }
    await perform(async () => {
      await onRecordPayout(employee.email, amount, draft.note);
      setPayouts((current) => ({ ...current, [employee.email]: { amount: "", note: "" } }));
    }, `Payout recorded for ${employee.email}.`);
  };

  return <section className="space-y-5">
    <header className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-[9px] font-bold uppercase tracking-[.18em] text-[#8a744f]">People & compensation</p><h2 className="mt-2 text-3xl font-bold tracking-tight">Payroll management</h2><p className="mt-2 text-sm text-[#17231f]/55">Review commission earnings, manage sales associate rates, record payouts and reconcile balances.</p></div><div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-white px-4 py-2 text-xs font-semibold text-[#17231f]/60">{summaries.length} sales associates tracked</span><ExportCsvButton filename="employee-commission-rates" headers={["Email", "Status", "Rate per pair BIF"]} rows={members.filter((member) => member.role === "employee").map((member) => [member.email, member.status, member.commissionRateBif ?? settings.defaultCommissionBif])}/><ExportCsvButton filename="employee-balances" headers={["Email", "Status", "Rate per pair BIF", "Orders", "Pairs sold", "Earned BIF", "Paid BIF", "Outstanding BIF"]} rows={filtered.map((employee) => [employee.email, employee.status, employee.commissionRateBif, employee.confirmedOrders, employee.confirmedPieces, employee.earnedBif, employee.paidBif, employee.remainingBif])}/><ExportCsvButton filename="payout-history" headers={["Paid at", "Sales associate", "Amount BIF", "Note", "Paid by", "Reference"]} rows={payoutHistory.map((payout) => [payout.paidAt, payout.email, payout.amountBif, payout.note, payout.paidBy, payout.id])}/><ExportCsvButton filename="commission-ledger" headers={["Date", "Sales associate", "Order ID", "Pairs", "Status", "Commission BIF"]} rows={commissionRows.map((order) => [order.date, order.email, order.orderId, order.pieces, order.status, order.commissionBif])}/></div></header>

    <div className="grid gap-3 sm:grid-cols-3"><SummaryMetric label="Total earned" value={bif(totalEarned)} hint="From pairs sold on assigned orders"/><SummaryMetric label="Total paid" value={bif(totalPaid)} hint={`${payoutHistory.length} recorded payouts`}/><SummaryMetric label="Outstanding" value={bif(totalDue)} hint="Remaining sales associate balances"/></div>

    <section className="rounded-2xl border border-[#17231f]/[.07] bg-white p-5 sm:p-6"><div className="max-w-3xl"><p className="text-[9px] font-bold uppercase tracking-[.15em] text-[#8a744f]">Payroll configuration</p><h3 className="mt-1 text-lg font-bold">Default commission rate</h3><p className="mt-1 text-xs leading-5 text-[#17231f]/55">Applies to sales associate accounts without a custom rate. Commissions are calculated per pair sold, including eligible orders that need their saved rate converted to the new calculation.</p><form onSubmit={submitDefault} className="mt-4 flex flex-wrap items-end gap-3"><label className="min-w-52 flex-1 text-[9px] font-bold uppercase tracking-[.12em] text-[#17231f]/60">Rate per pair sold (BIF)<input className="admin-input" type="number" min="0" max="100000000" step="1" value={defaultRate} onChange={(event) => setDefaultRate(event.target.value)} required/></label><button disabled={busy} className="rounded-xl bg-[#10261f] px-5 py-3 text-xs font-bold text-white disabled:opacity-50">{busy ? "Saving..." : "Save default rate"}</button></form></div></section>

    <section className="overflow-hidden rounded-2xl border border-[#17231f]/[.07] bg-white"><div className="border-b border-[#17231f]/[.06] p-5"><p className="text-[9px] font-bold uppercase tracking-[.15em] text-[#8a744f]">Individual rates</p><h3 className="mt-1 text-lg font-bold">Sales associate commission setup</h3><p className="mt-1 text-xs text-[#17231f]/50">Set a commission rate for each pair sold.</p></div><div className="overflow-x-auto"><table className="admin-data-table min-w-[700px]"><thead><tr><th>Sales associate</th><th>Account</th><th>Current rate</th><th>Update rate</th><th></th></tr></thead><tbody>{members.filter((member) => member.role === "employee").map((member) => <tr key={member.email}><td><span className="admin-table-primary">{member.email}</span></td><td><span className="capitalize">{member.status}</span></td><td>{bif(member.commissionRateBif ?? settings.defaultCommissionBif)} / pair</td><td colSpan={2}><form onSubmit={(event) => void submitRate(event, member)} className="flex items-center gap-2"><input aria-label={`Commission per pair rate for ${member.email}`} className="admin-input !mt-0 !w-44" type="number" min="0" max="100000000" step="1" value={rates[member.email] ?? ""} onChange={(event) => setRates({ ...rates, [member.email]: event.target.value })} required/><button disabled={busy} className="rounded-xl border border-[#17231f]/10 px-4 py-2.5 text-xs font-bold disabled:opacity-50">Save rate</button></form></td></tr>)}</tbody></table>{members.every((member) => member.role !== "employee") && <p className="p-8 text-center text-xs text-[#17231f]/50">No sales associate accounts yet. Create a sales associate account in Team to set an individual rate.</p>}</div></section>

    <section className="overflow-hidden rounded-2xl border border-[#17231f]/[.07] bg-white"><div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#17231f]/[.06] p-5"><div><p className="text-[9px] font-bold uppercase tracking-[.15em] text-[#8a744f]">Sales associate balances</p><h3 className="mt-1 text-lg font-bold">Earned, paid and outstanding</h3><p className="mt-1 text-xs text-[#17231f]/50">Record a payout against the sales associate's current outstanding balance.</p></div><div className="flex flex-wrap gap-2"><input aria-label="Search payroll by sales associate email" className="admin-filter !min-w-48" placeholder="Search sales associates..." value={search} onChange={(event) => setSearch(event.target.value)}/><select aria-label="Filter payroll by balance" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="admin-filter"><option value="all">All balances</option><option value="owing">Has balance due</option><option value="settled">Settled</option></select></div></div><div className="overflow-x-auto"><table className="admin-data-table min-w-[1000px]"><thead><tr><th>Sales associate</th><th>Rate / pair</th><th>Orders</th><th>Pairs sold</th><th>Earned</th><th>Paid</th><th>Outstanding</th><th>Record payout</th></tr></thead><tbody>{filtered.map((employee) => { const draft = payouts[employee.email] ?? { amount: "", note: "" }; return <tr key={employee.email}><td><span className="admin-table-primary">{employee.email}<span>{employee.status} account</span></span></td><td>{bif(employee.commissionRateBif)}</td><td>{employee.confirmedOrders}</td><td>{employee.confirmedPieces}</td><td>{bif(employee.earnedBif)}</td><td>{bif(employee.paidBif)}</td><td className="font-bold">{bif(employee.remainingBif)}</td><td><form onSubmit={(event) => void submitPayout(event, employee)} className="flex min-w-[340px] items-center gap-2"><input aria-label={`Payout amount for ${employee.email}`} className="admin-input !mt-0 !w-32" type="number" min="1" max={employee.remainingBif} step="1" placeholder="Amount (BIF)" value={draft.amount} onChange={(event) => setPayouts({ ...payouts, [employee.email]: { ...draft, amount: event.target.value } })} required/><input aria-label={`Payout note for ${employee.email}`} className="admin-input !mt-0 min-w-32 flex-1" placeholder="Note (optional)" value={draft.note} onChange={(event) => setPayouts({ ...payouts, [employee.email]: { ...draft, note: event.target.value } })}/><button disabled={busy || employee.remainingBif <= 0} className="rounded-xl bg-[#10261f] px-3 py-2.5 text-[10px] font-bold text-white disabled:opacity-50">Pay</button></form></td></tr>; })}</tbody></table>{filtered.length === 0 && <p className="p-8 text-center text-xs text-[#17231f]/50">No sales associate balances match these filters.</p>}</div></section>

    <section className="overflow-hidden rounded-2xl border border-[#17231f]/[.07] bg-white"><div className="border-b border-[#17231f]/[.06] p-5"><p className="text-[9px] font-bold uppercase tracking-[.15em] text-[#8a744f]">Audit trail</p><h3 className="mt-1 text-lg font-bold">Payout history</h3></div><div className="overflow-x-auto"><table className="admin-data-table min-w-[720px]"><thead><tr><th>Date paid</th><th>Sales associate</th><th>Amount</th><th>Note</th><th>Recorded by</th><th>Reference</th></tr></thead><tbody>{payoutHistory.map((payout) => <tr key={payout.id}><td>{new Date(payout.paidAt).toLocaleString()}</td><td>{payout.email}</td><td className="font-bold">{bif(payout.amountBif)}</td><td>{payout.note || "-"}</td><td>{payout.paidBy}</td><td className="font-mono text-[10px]">{payout.id.slice(0, 8)}</td></tr>)}</tbody></table>{payoutHistory.length === 0 && <p className="p-8 text-center text-xs text-[#17231f]/50">Payouts will appear here after they are recorded.</p>}</div></section>

    <section className="overflow-hidden rounded-2xl border border-[#17231f]/[.07] bg-white"><div className="border-b border-[#17231f]/[.06] p-5"><p className="text-[9px] font-bold uppercase tracking-[.15em] text-[#8a744f]">Commission ledger</p><h3 className="mt-1 text-lg font-bold">Eligible orders</h3><p className="mt-1 text-xs text-[#17231f]/50">Commissions are based on the number of pairs sold in each eligible order.</p></div><div className="overflow-x-auto"><table className="admin-data-table min-w-[700px]"><thead><tr><th>Earned date</th><th>Sales associate</th><th>Order</th><th>Pairs</th><th>Status</th><th>Commission</th></tr></thead><tbody>{commissionRows.map((order) => <tr key={`${order.email}-${order.orderId}`}><td>{new Date(order.date).toLocaleString()}</td><td>{order.email}</td><td>#{order.orderId.slice(0, 8)}</td><td>{order.pieces}</td><td><span className="capitalize">{order.status}</span></td><td className="font-bold">{bif(order.commissionBif)}</td></tr>)}</tbody></table>{commissionRows.length === 0 && <p className="p-8 text-center text-xs text-[#17231f]/50">No commission-eligible assigned orders yet.</p>}</div></section>
    {error && <p className="text-xs text-red-700" role="alert">{error}</p>}{notice && <p className="text-xs text-emerald-800" role="status">{notice}</p>}
  </section>;
}

function SummaryMetric({ label, value, hint }: { label: string; value: string; hint: string }) {
  return <article className="admin-metric-card"><div><p className="admin-metric-label">{label}</p><p className="admin-metric-value">{value}</p><p className="admin-metric-hint">{hint}</p></div></article>;
}

