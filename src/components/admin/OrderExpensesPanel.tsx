import { useState, type FormEvent } from "react";
import type { ExpenseRecord } from "../../lib/api";
import AdminIcon from "./AdminIcon";
import { useLanguage } from "../../lib/i18n";

type NewExpense = Omit<ExpenseRecord, "id" | "createdAt" | "systemGenerated"> & { type: "operating" | "product" };
type Props = {
  orderId: string;
  expenses: ExpenseRecord[];
  canManage: boolean;
  busy: boolean;
  onSave: (expense: NewExpense) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
};
const localDate = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};
const bif = (value: number) => `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value)} BIF`;

export default function OrderExpensesPanel({ orderId, expenses, canManage, busy, onSave, onDelete }: Props) {
  const { t } = useLanguage();
  const [date, setDate] = useState(localDate());
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const total = expenses.reduce((sum, entry) => sum + entry.amount, 0);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsedAmount = Number(amount);
    if (!category.trim() || !description.trim() || !Number.isSafeInteger(parsedAmount) || parsedAmount <= 0) {
      setError("Enter a category, description, and positive whole-number amount in BIF.");
      return;
    }
    setError("");
    await onSave({ date, type: "operating", category: category.trim(), description: description.trim(), amount: parsedAmount, orderId });
    setCategory(""); setDescription(""); setAmount("");
  };

  return <section className="mt-5 rounded-2xl border border-[#17231f]/[.07] bg-white p-5 sm:p-6"><div className="flex items-start justify-between gap-3"><div><p className="text-[9px] font-bold uppercase tracking-[.15em] text-[#8a744f]">Custom order costs</p><h3 className="mt-1 text-sm font-bold">Expenses for this order</h3></div><strong className="text-xs">{bif(total)}</strong></div>
    {expenses.length ? <div className="mt-3 divide-y divide-[#17231f]/[.06]">{expenses.map((entry) => <article key={entry.id} className="flex items-center gap-3 py-3"><div className="min-w-0 flex-1"><strong className="block text-xs">{entry.description}</strong><span className="mt-1 block text-[10px] text-[#17231f]/50">{t(entry.category)} - {new Date(`${entry.date}T00:00:00`).toLocaleDateString()}</span></div><strong className="text-xs">- {bif(entry.amount)}</strong>{canManage && <button type="button" className="grid size-8 place-items-center rounded-lg text-red-700 hover:bg-red-50" aria-label={`${t("Delete")} ${t(entry.description)}`} disabled={busy} onClick={() => { if (window.confirm(t("Delete this order expense?"))) void onDelete(entry.id); }}><AdminIcon name="trash" size={15}/></button>}</article>)}</div> : <p className="mt-3 rounded-xl bg-[#f7f7f3] p-4 text-xs text-[#17231f]/50">{t("No expenses have been recorded for this order.")}</p>}
    {canManage && <form onSubmit={submit} className="mt-4 grid gap-3 border-t border-[#17231f]/[.06] pt-4 sm:grid-cols-2"><label className="text-[9px] font-bold uppercase tracking-[.12em] text-[#17231f]/60">Date<input className="admin-input" type="date" value={date} onChange={(event) => setDate(event.target.value)} required/></label><label className="text-[9px] font-bold uppercase tracking-[.12em] text-[#17231f]/60">Category<input className="admin-input" value={category} onChange={(event) => setCategory(event.target.value)} placeholder="Materials, transport..." maxLength={80} required/></label><label className="sm:col-span-2 text-[9px] font-bold uppercase tracking-[.12em] text-[#17231f]/60">Description<input className="admin-input" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What was spent for this order?" maxLength={180} required/></label><label className="text-[9px] font-bold uppercase tracking-[.12em] text-[#17231f]/60">Amount (BIF)<input className="admin-input" type="number" min="1" step="1" value={amount} onChange={(event) => setAmount(event.target.value)} required/></label>{error && <p className="self-end text-xs text-red-700" role="alert">{error}</p>}<button disabled={busy} className="sm:col-span-2 inline-flex items-center justify-center gap-2 rounded-xl bg-[#10261f] px-4 py-3 text-xs font-bold text-white disabled:opacity-50"><AdminIcon name="plus" size={15}/>{busy ? "Saving..." : "Add order expense"}</button></form>}
  </section>;
}

