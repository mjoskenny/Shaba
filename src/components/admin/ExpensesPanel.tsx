import { useMemo, useState, type FormEvent } from "react";
import type { Product } from "../../data";
import type { ExpenseRecord, OrderRecord } from "../../lib/api";
import AdminIcon from "./AdminIcon";
import ExportCsvButton from "./ExportCsvButton";
import { useLanguage } from "../../lib/i18n";

type NewExpense = Omit<ExpenseRecord, "id" | "createdAt" | "systemGenerated"> & { type: "operating" | "product" };
type Props = {
  expenses: ExpenseRecord[];
  orders: OrderRecord[];
  products: Product[];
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

export default function ExpensesPanel({ expenses, orders, products, canManage, busy, onSave, onDelete }: Props) {
  const { t } = useLanguage();
  const [date, setDate] = useState(localDate());
  const [type, setType] = useState<"operating" | "product">("operating");
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [productQuantities, setProductQuantities] = useState<Record<string, string>>({});
  const productSlugs = Object.keys(productQuantities);
  const [orderIds, setOrderIds] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [error, setError] = useState("");

  const visible = useMemo(() => expenses.filter((entry) => {
    const linkedOrderIds = entry.orderIds ?? (entry.orderId ? [entry.orderId] : []);
    const linkedProductSlugs = entry.productSlugs ?? (entry.productSlug ? [entry.productSlug] : []);
    const linkedOrderNames = linkedOrderIds.map((id) => {
      const order = orders.find((candidate) => candidate.id === id);
      return `${id} ${order?.customer?.name ?? ""}`;
    }).join(" ");
    const linkedProductNames = linkedProductSlugs.map((slug) => {
      const product = products.find((candidate) => candidate.slug === slug);
      return `${slug} ${product?.name ?? ""}`;
    }).join(" ");
    const text = `${entry.description} ${entry.category} ${linkedOrderNames} ${linkedProductNames} ${entry.employeeEmail ?? ""}`.toLowerCase();
    return text.includes(query.toLowerCase()) && (typeFilter === "all" || entry.type === typeFilter);
  }).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)), [expenses, orders, products, query, typeFilter]);
  const totals = useMemo(() => expenses.reduce((sum, entry) => {
    if (entry.type === "salary") sum.salary += entry.amount;
    else if (entry.type === "product") sum.product += entry.amount;
    else sum.operating += entry.amount;
    return sum;
  }, { salary: 0, product: 0, operating: 0 }), [expenses]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    const parsedAmount = Number(amount);
    if (!category.trim() || !description.trim() || !Number.isSafeInteger(parsedAmount) || parsedAmount <= 0) {
      setError("Enter a category, description, and a valid positive amount in BIF.");
      return;
    }
    if (type === "product" && (!productSlugs.length || productSlugs.some((slug) => !Number.isSafeInteger(Number(productQuantities[slug])) || Number(productQuantities[slug]) < 1))) {
      setError("Select products and enter at least one piece for each.");
      return;
    }
    await onSave({
      date, type, category: category.trim(), description: description.trim(), amount: parsedAmount,
      ...(type === "product" ? { productSlugs, productQuantities: Object.fromEntries(productSlugs.map((slug) => [slug, Number(productQuantities[slug])])), ...(productSlugs.length === 1 ? { productSlug: productSlugs[0], quantity: Number(productQuantities[productSlugs[0]]) } : {}) } : {}),
      ...(orderIds.length ? { orderIds, ...(orderIds.length === 1 ? { orderId: orderIds[0] } : {}) } : {}),
    });
    setCategory(""); setDescription(""); setAmount(""); setProductQuantities({}); setOrderIds([]);
  };

  return <section className="space-y-5">
    <header><p className="text-[9px] font-bold uppercase tracking-[.18em] text-[#8a744f]">Finance - BIF</p><h2 className="mt-2 text-3xl font-bold tracking-tight">Expenses</h2><p className="mt-2 text-sm text-[#17231f]/55">Record costs, attach them to products or orders, and review accrued employee commissions.</p></header>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Summary label="All recorded costs" value={bif(totals.salary + totals.product + totals.operating)} />
      <Summary label="Order / product costs" value={bif(totals.product)} />
      <Summary label="Operating costs" value={bif(totals.operating)} />
      <Summary label="Earned commissions" value={bif(totals.salary)} />
    </div>
    <div className="grid items-start gap-5 xl:grid-cols-[.8fr_1.2fr]">
      {canManage && <section className="rounded-2xl border border-[#17231f]/[.07] bg-white p-5 sm:p-6"><p className="text-[9px] font-bold uppercase tracking-[.15em] text-[#8a744f]">Expense entry</p><h3 className="mt-1 text-lg font-bold">Record a cost</h3>
        <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-[9px] font-bold uppercase tracking-[.12em] text-[#17231f]/65">Date<input className="admin-input" type="date" value={date} onChange={(event) => setDate(event.target.value)} required/></label>
          <div className="sm:col-span-2"><span className="text-[9px] font-bold uppercase tracking-[.12em] text-[#17231f]/65">Expense type</span><div role="tablist" aria-label="Expense type" className="mt-2 inline-flex rounded-xl bg-[#f1f0eb] p-1"><button type="button" role="tab" aria-selected={type === "operating"} onClick={() => setType("operating")} className={`rounded-lg px-4 py-2.5 text-xs font-bold transition ${type === "operating" ? "bg-white text-[#10261f] shadow-sm" : "text-[#17231f]/55"}`}>Order / operating cost</button><button type="button" role="tab" aria-selected={type === "product"} onClick={() => setType("product")} className={`rounded-lg px-4 py-2.5 text-xs font-bold transition ${type === "product" ? "bg-white text-[#10261f] shadow-sm" : "text-[#17231f]/55"}`}>Product cost</button></div></div>
          <label className="text-[9px] font-bold uppercase tracking-[.12em] text-[#17231f]/65">Category<input className="admin-input" value={category} onChange={(event) => setCategory(event.target.value)} placeholder="Materials, transport..." maxLength={80} required/></label>
          <label className="text-[9px] font-bold uppercase tracking-[.12em] text-[#17231f]/65">Amount (BIF)<input className="admin-input" type="number" min="1" step="1" value={amount} onChange={(event) => setAmount(event.target.value)} required/></label>
          <label className="sm:col-span-2 text-[9px] font-bold uppercase tracking-[.12em] text-[#17231f]/65">Description<input className="admin-input" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What was this expense for?" maxLength={180} required/></label>
          {type === "product" && <ProductQuantitySelector products={products} quantities={productQuantities} onChange={setProductQuantities} />}
          <MultiSelectList label="Related orders (optional)" options={orders.map((order) => ({ value: order.id, label: `#${order.id.slice(0, 8)} - ${order.customer?.name || "Customer"} - ${order.source === "custom" ? "Custom" : "Store"}` }))} selected={orderIds} onChange={setOrderIds} />
          <p className="sm:col-span-2 rounded-xl bg-[#f1f0eb] px-4 py-3 text-xs text-[#17231f]/60">The amount above is the total expense and is recorded once, even when it covers several products or orders.</p>
          {error && <p className="sm:col-span-2 text-xs text-red-700" role="alert">{error}</p>}
          <button type="submit" disabled={busy} className="sm:col-span-2 inline-flex items-center justify-center gap-2 rounded-xl bg-[#10261f] px-4 py-3 text-xs font-bold text-white disabled:opacity-50"><AdminIcon name="plus" size={15}/>{busy ? "Saving..." : "Save expense"}</button>
        </form>
      </section>}
      <section className="rounded-2xl border border-[#17231f]/[.07] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#17231f]/[.06] p-4 sm:p-5"><div><p className="text-[9px] font-bold uppercase tracking-[.15em] text-[#8a744f]">Ledger</p><h3 className="mt-1 font-bold">{visible.length} records</h3></div><div className="flex flex-wrap gap-2"><input aria-label="Search expenses" className="admin-filter !min-w-0" placeholder="Search expenses..." value={query} onChange={(event) => setQuery(event.target.value)}/><select aria-label="Filter expenses by type" className="admin-filter !min-w-0" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}><option value="all">All types</option><option value="operating">Operating</option><option value="product">Product</option><option value="salary">Salary</option></select><ExportCsvButton filename="expenses-ledger" headers={["Date", "Type", "Category", "Description", "Amount BIF", "Products (pieces)", "Orders", "Employee"]} rows={visible.map((entry) => { const slugs = entry.productSlugs ?? (entry.productSlug ? [entry.productSlug] : []); const relatedOrders = entry.orderIds ?? (entry.orderId ? [entry.orderId] : []); return [entry.date, entry.type, entry.category, entry.description, entry.amount, slugs.map((slug) => `${products.find((product) => product.slug === slug)?.name ?? slug} x ${entry.productQuantities?.[slug] ?? (slugs.length === 1 ? entry.quantity ?? 1 : 1)}`).join("; "), relatedOrders.map((id) => `#${id.slice(0, 8)}${orders.find((order) => order.id === id)?.customer?.name ? ` ${orders.find((order) => order.id === id)?.customer?.name}` : ""}`).join("; "), entry.employeeEmail]; })}/></div></div>
        <div className="divide-y divide-[#17231f]/[.06]">{visible.map((entry) => { const productSlugs = entry.productSlugs ?? (entry.productSlug ? [entry.productSlug] : []); const orderIds = entry.orderIds ?? (entry.orderId ? [entry.orderId] : []); return <article key={entry.id} className="flex items-center gap-3 p-4 sm:p-5"><span className={`grid size-10 shrink-0 place-items-center rounded-xl ${entry.type === "salary" ? "bg-[#f4efe2] text-[#8a744f]" : "bg-[#f1f3ef] text-[#10261f]"}`}><AdminIcon name={entry.type === "salary" ? "team" : "expense"} size={17}/></span><div className="min-w-0 flex-1"><strong className="block truncate text-xs">{entry.description}</strong><span className="mt-1 block truncate text-[10px] text-[#17231f]/55">{t(entry.category)}{productSlugs.length ? ` - ${t("Products")}: ${productSlugs.map((slug) => `${t(products.find((product) => product.slug === slug)?.name ?? slug)} x ${entry.productQuantities?.[slug] ?? (productSlugs.length === 1 ? entry.quantity ?? 1 : 1)}`).join(", ")}` : ""}{orderIds.length ? ` - ${t("Orders")}: ${orderIds.map((id) => { const order = orders.find((candidate) => candidate.id === id); return `#${id.slice(0, 8)}${order?.customer?.name ? ` ${order.customer.name}` : ""}`; }).join(", ")}` : ""}{entry.employeeEmail ? ` - ${entry.employeeEmail}` : ""}</span><small className="mt-1 block text-[9px] text-[#17231f]/40">{new Date(`${entry.date}T00:00:00`).toLocaleDateString()}</small></div><strong className="shrink-0 text-xs">- {bif(entry.amount)}</strong>{canManage && !entry.systemGenerated && <button type="button" className="grid size-8 place-items-center rounded-lg text-red-700 hover:bg-red-50" aria-label={`${t("Delete")} ${t(entry.description)}`} title={t("Delete expense")} disabled={busy} onClick={() => { if (window.confirm(t("Delete this expense record?"))) void onDelete(entry.id); }}><AdminIcon name="trash" size={15}/></button>}</article>; })}
          {visible.length === 0 && <div className="p-10 text-center"><p className="text-sm font-bold">No expenses found</p><p className="mt-1 text-xs text-[#17231f]/50">Add an expense or change the search filters.</p></div>}
        </div>
      </section>
    </div>
  </section>;
}

function ProductQuantitySelector({ products, quantities, onChange }: { products: Product[]; quantities: Record<string, string>; onChange: (quantities: Record<string, string>) => void }) {
  const toggle = (slug: string) => {
    const next = { ...quantities };
    if (slug in next) delete next[slug]; else next[slug] = "1";
    onChange(next);
  };
  return <fieldset className="sm:col-span-2 min-w-0"><legend className="text-[9px] font-bold uppercase tracking-[.12em] text-[#17231f]/65">Products and pieces covered by this total</legend><div className="mt-2 max-h-52 overflow-y-auto rounded-xl border border-[#17231f]/10 bg-white p-2">{products.length ? products.map((product) => { const selected = product.slug in quantities; return <div key={product.slug} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-[#f5f4ef]"><label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-xs"><input type="checkbox" checked={selected} onChange={() => toggle(product.slug)} className="accent-[#10261f]"/><span className="truncate">{product.name} - {product.category}</span></label>{selected && <label className="flex shrink-0 items-center gap-2 text-[9px] font-bold uppercase tracking-[.1em] text-[#17231f]/55">Pieces<input aria-label={`Pieces for ${product.name}`} className="admin-input !mt-0 !w-20" type="number" min="1" step="1" value={quantities[product.slug]} onChange={(event) => onChange({ ...quantities, [product.slug]: event.target.value })} required/></label>}</div>; }) : <p className="p-2 text-xs text-[#17231f]/45">No products available.</p>}</div><p className="mt-1 text-[10px] text-[#17231f]/45">{Object.keys(quantities).length} products selected - enter pieces for each product.</p></fieldset>;
}

function MultiSelectList({ label, options, selected, onChange }: { label: string; options: Array<{ value: string; label: string }>; selected: string[]; onChange: (values: string[]) => void }) {
  const toggle = (value: string) => onChange(selected.includes(value) ? selected.filter((entry) => entry !== value) : [...selected, value]);
  return <fieldset className="sm:col-span-2 min-w-0"><legend className="text-[9px] font-bold uppercase tracking-[.12em] text-[#17231f]/65">{label}</legend><div className="mt-2 max-h-40 overflow-y-auto rounded-xl border border-[#17231f]/10 bg-white p-2">{options.length ? options.map((option) => <label key={option.value} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-xs hover:bg-[#f5f4ef]"><input type="checkbox" checked={selected.includes(option.value)} onChange={() => toggle(option.value)} className="accent-[#10261f]"/><span>{option.label}</span></label>) : <p className="p-2 text-xs text-[#17231f]/45">No options available.</p>}</div><p className="mt-1 text-[10px] text-[#17231f]/45">{selected.length} selected</p></fieldset>;
}

function Summary({ label, value }: { label: string; value: string }) {
  return <article className="rounded-2xl border border-[#17231f]/[.07] bg-white p-4"><p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#17231f]/50">{label}</p><strong className="mt-2 block text-xl">{value}</strong></article>;
}


