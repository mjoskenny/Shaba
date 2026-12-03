import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import type { Product } from "../../data";
import { calculateProductSubtotal, parseOrderPrice, type OrderRecord, type OrderAssignee } from "../../lib/api";

type Props = {
  order: OrderRecord | null;
  products: Product[];
  assignees: OrderAssignee[];
  busy: boolean;
  onClose: () => void;
  onChange: (order: OrderRecord) => void;
  onSave: (order: OrderRecord) => Promise<void>;
  onUploadImage: (file: File, complete: (url: string) => void) => void;
};
const orderStatuses = ["new", "confirmed", "making", "ready", "completed", "cancelled"];
const formatBif = (value: number) => `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value)} BIF`;

export default function OrderEditorModal({ order, products, assignees, busy, onClose, onChange, onSave, onUploadImage }: Props) {
  const formRef = useRef<HTMLFormElement>(null);
  const [productSubtotal, setProductSubtotal] = useState(0);
  const [advancePaid, setAdvancePaid] = useState(0);

  useEffect(() => {
    setProductSubtotal(order ? calculateProductSubtotal(order.items) : 0);
  }, [order?.items]);
  useEffect(() => {
    setAdvancePaid(order?.advancePaid ?? 0);
  }, [order?.id, order?.advancePaid]);

  if (!order) return null;
  const updateProductSubtotal = (event: ChangeEvent<HTMLFormElement>) => {
    const form = new FormData(event.currentTarget);
    const subtotal = order.items.reduce((sum, item, index) => {
      const selectedProduct = products.find((product) => product.slug === String(form.get(`itemProduct-${index}`) ?? item.slug ?? ""));
      const rawPrice = order.id ? String(form.get(`itemPrice-${index}`) ?? item.price ?? "") : selectedProduct?.price ?? "";
      const rawQuantity = Number(form.get(`itemQuantity-${index}`) ?? item.quantity);
      return sum + parseOrderPrice(rawPrice) * (Number.isSafeInteger(rawQuantity) ? rawQuantity : 0);
    }, 0);
    setProductSubtotal(subtotal);
    const requestedAdvance = Number(form.get("advancePaid") ?? order.advancePaid ?? 0);
    setAdvancePaid(Number.isSafeInteger(requestedAdvance) ? Math.max(0, requestedAdvance) : 0);
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const items = order.items.map((item, index) => {
      const quantity = Number(form.get(`itemQuantity-${index}`));
      if (!order.id) {
        const product = products.find((candidate) => candidate.slug === String(form.get(`itemProduct-${index}`) ?? ""));
        return { ...item, ...(product ? { slug: product.slug, name: product.name, price: product.price, image: product.image } : {}), quantity };
      }
      return { ...item, slug: String(form.get(`itemSlug-${index}`) ?? "").trim(), name: String(form.get(`itemName-${index}`) ?? "").trim(), size: String(form.get(`itemSize-${index}`) ?? "").trim(), price: String(form.get(`itemPrice-${index}`) ?? "").trim(), quantity };
    });
    const calculatedSubtotal = calculateProductSubtotal(items);
    const requestedAdvance = Number(form.get("advancePaid") ?? order.advancePaid ?? 0);
    const paidInAdvance = Number.isSafeInteger(requestedAdvance) ? Math.min(calculatedSubtotal, Math.max(0, requestedAdvance)) : 0;
    const data: OrderRecord = {
      ...order,
      items,
      total: formatBif(calculatedSubtotal),
      productSubtotal: calculatedSubtotal,
      advancePaid: paidInAdvance,
      orderAdjustment: 0,
      status: String(form.get("status") ?? "new"),
      source: order.source ?? "custom",
      assignedEmployee: String(form.get("assignedEmployee") ?? "").trim().toLowerCase(),
      createdAt: new Date(String(form.get("createdAt"))).toISOString(),
      customer: {
        name: String(form.get("customerName") ?? "").trim(),
        phone: String(form.get("phone") ?? "").trim(),
        fulfillment: String(form.get("fulfillment") ?? "Pickup"),
        area: String(form.get("area") ?? "").trim(),
        note: String(form.get("note") ?? "").trim(),
      },
    };
    void onSave(data);
  };
  const stamp = Number.isNaN(Date.parse(order.createdAt)) ? "" : new Date(order.createdAt).toISOString().slice(0, 16);
  const addItem = () => onChange({ ...order, items: [...order.items, { name: "", quantity: 1, size: "", price: "" }] });
  const removeItem = (index: number) => onChange({ ...order, items: order.items.filter((_, itemIndex) => itemIndex !== index) });
  const uploadItemImage = (index: number, file: File) => onUploadImage(file, (url) => onChange({ ...order, items: order.items.map((item, itemIndex) => itemIndex === index ? { ...item, image: url } : item) }));

  return <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#10261f]/60 p-3 backdrop-blur-sm sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section role="dialog" aria-modal="true" aria-label={order.id ? "Edit order" : "Create order"} className="max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-[#fbfbf8] shadow-2xl"><header className="sticky top-0 z-10 flex items-center justify-between border-b border-[#17231f]/[.08] bg-[#fbfbf8]/95 px-5 py-4 backdrop-blur sm:px-7"><div><p className="text-[9px] font-bold uppercase tracking-[.18em] text-[#8a744f]">SHABA - ORDER MANAGEMENT</p><h2 className="mt-1 text-lg font-bold">{order.id ? `Edit order #${order.id.slice(0, 8)}` : "Create order"}</h2></div><button type="button" onClick={onClose} aria-label="Close" className="grid size-9 place-items-center rounded-full bg-[#f0efe9] text-xl">x</button></header>
    <form ref={formRef} onChange={updateProductSubtotal} onSubmit={submit} className="space-y-6 p-5 sm:p-7">
      <section><h3 className="text-sm font-bold">Order summary</h3><div className="mt-3 grid gap-4 sm:grid-cols-2"><Field label="Full order total - calculated"><input readOnly className="admin-input bg-[#f1f0eb] font-bold" value={formatBif(productSubtotal)}/></Field><Field label="Advance paid (BIF)"><input name="advancePaid" type="number" min="0" max={productSubtotal} step="1" inputMode="numeric" className="admin-input" defaultValue={order.advancePaid ?? 0}/></Field><div className="rounded-xl bg-[#f1eee5] px-4 py-3"><span className="text-[9px] font-bold uppercase tracking-[.13em] text-[#17231f]/55">Remaining balance</span><strong className="mt-1 block text-sm">{formatBif(Math.max(0, productSubtotal - Math.min(productSubtotal, advancePaid)))}</strong></div><Field label="Status"><select name="status" className="admin-input" defaultValue={order.status}>{orderStatuses.map((status) => <option key={status}>{status}</option>)}</select></Field><Field label="Order date"><input name="createdAt" required type="datetime-local" className="admin-input" defaultValue={stamp}/></Field><Field label="Assigned sales associate - needed for commission"><select name="assignedEmployee" className="admin-input" defaultValue={order.assignedEmployee ?? ""}><option value="">Unassigned</option>{assignees.map((member) => <option key={member.email} value={member.email}>{member.email}</option>)}</select></Field></div><p className="mt-3 rounded-xl bg-[#f1eee5] px-4 py-3 text-xs text-[#17231f]/65">The full order total stays unchanged. The remaining balance updates automatically as you record an advance.</p><p className="mt-3 rounded-xl bg-[#f1eee5] px-4 py-3 text-xs text-[#17231f]/65">Custom orders you create here are tracked separately from storefront checkouts. The assigned sales associate earns their configured commission for each pair sold when this order is confirmed; cancelled orders are excluded.</p></section>
      <section><div className="flex items-center justify-between"><div><h3 className="text-sm font-bold">Customer & delivery</h3><p className="mt-1 text-xs text-[#17231f]/45">Edit every contact and fulfillment detail.</p></div></div><div className="mt-3 grid gap-4 sm:grid-cols-2"><Field label="Customer name"><input name="customerName" required className="admin-input" defaultValue={order.customer?.name}/></Field><Field label="Phone"><input name="phone" required type="tel" className="admin-input" defaultValue={order.customer?.phone}/></Field><Field label="Fulfillment"><select name="fulfillment" className="admin-input" defaultValue={order.customer?.fulfillment || "Pickup"}><option>Pickup</option><option>Delivery</option></select></Field><Field label="Area / address"><input name="area" className="admin-input" defaultValue={order.customer?.area}/></Field><div className="sm:col-span-2"><Field label="Customer note"><textarea name="note" className="admin-input min-h-20" defaultValue={order.customer?.note}/></Field></div></div></section>
      <section>
        <div className="flex items-center justify-between">
          <div><h3 className="text-sm font-bold">Order items</h3><p className="mt-1 text-xs text-[#17231f]/45">{order.id ? "Update product details and quantities." : "Select a product and quantity. The subtotal uses the product price."}</p></div>
          <button type="button" onClick={addItem} className="rounded-xl border border-[#17231f]/10 px-3 py-2 text-xs font-bold">+ Add item</button>
        </div>
        <div className="mt-3 space-y-3">{order.items.map((item, index) => <article key={`${item.slug ?? item.name}-${index}`} className="rounded-2xl border border-[#17231f]/[.08] bg-white p-4">
          <div className="mb-2 flex justify-end"><button type="button" disabled={order.items.length === 1} onClick={() => removeItem(index)} className="text-[10px] font-bold text-red-700 disabled:opacity-40">Remove item</button></div>
          <div className="grid gap-3 sm:grid-cols-2">
            {order.id ? <>
              <Field label="Product name"><input name={`itemName-${index}`} required className="admin-input" defaultValue={item.name}/></Field>
              <Field label="Product reference"><input name={`itemSlug-${index}`} className="admin-input" defaultValue={item.slug}/></Field>
              <Field label="Size"><input name={`itemSize-${index}`} className="admin-input" defaultValue={item.size}/></Field>
              <Field label="Unit price"><input name={`itemPrice-${index}`} required inputMode="numeric" className="admin-input" defaultValue={item.price}/></Field>
            </> : <Field label="Select item"><select name={`itemProduct-${index}`} required className="admin-input" value={item.slug ?? ""} onChange={(event) => {
              const product = products.find((candidate) => candidate.slug === event.target.value);
              onChange({ ...order, items: order.items.map((current, itemIndex) => itemIndex === index ? { ...current, slug: product?.slug, name: product?.name ?? "", price: product?.price ?? "", image: product?.image } : current) });
            }}><option value="">Choose a product</option>{products.map((product) => <option key={product.slug} value={product.slug}>{product.name} - {product.price}</option>)}</select></Field>}
            <Field label="Quantity"><input name={`itemQuantity-${index}`} required min="1" max="999" type="number" className="admin-input" defaultValue={item.quantity}/></Field>
            {order.id && <Field label="Upload item image"><input type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="mt-2 block w-full text-xs" onChange={(event) => { const file = event.target.files?.[0]; if (file) uploadItemImage(index, file); }}/></Field>}
          </div>
          {item.image && <img src={item.image} alt="Order item" className="mt-3 size-16 rounded-lg object-cover"/>}
        </article>)}</div>
      </section>
      <div className="flex justify-end gap-3 border-t border-[#17231f]/[.07] pt-5"><button type="button" onClick={onClose} className="rounded-xl border border-[#17231f]/10 px-4 py-3 text-xs font-bold">Cancel</button><button disabled={busy} className="rounded-xl bg-[#10261f] px-5 py-3 text-xs font-bold text-white disabled:opacity-50">{busy ? "Saving..." : order.id ? "Save order" : "Create order"}</button></div>
    </form>
  </section></div>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) { return <label className="block text-[9px] font-bold uppercase tracking-[.13em] text-[#17231f]/65">{label}<span className="block">{children}</span></label>; }

