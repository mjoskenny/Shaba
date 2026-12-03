import { useMemo } from "react";
import type { Product } from "../../data";
import { calculateOrderCommission, getOrderPaymentSummary, isConfirmedOrder, parseOrderPrice, type ExpenseRecord, type OrderRecord, type StoreInsights } from "../../lib/api";
import AdminIcon from "./AdminIcon";
import ExportCsvButton from "./ExportCsvButton";

type Props = {
  expenses: ExpenseRecord[];
  orders: OrderRecord[];
  products: Product[];
  insights: StoreInsights | null;
  period: 7 | 30 | 90;
  onPeriodChange: (period: 7 | 30 | 90) => void;
  analyticsError?: string;
  onRetryAnalytics?: () => void;
  canViewFinance?: boolean;
};

const localDateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const bif = (value: number) => `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value)} BIF`;
const parseAmount = (value: string) => Number(value.replace(/[^\d.-]/g, "")) || 0;

export default function AccountingPanel({ expenses, orders, products, insights, period, onPeriodChange, analyticsError, onRetryAnalytics, canViewFinance = false }: Props) {
  const cutoff = useMemo(() => {
    const value = new Date();
    value.setHours(0, 0, 0, 0);
    value.setDate(value.getDate() - (period - 1));
    return value;
  }, [period]);
  const periodExpenses = expenses.filter((entry) => new Date(`${entry.date}T00:00:00`) >= cutoff);
  const periodOrders = orders.filter((order) => isConfirmedOrder(order) && new Date(order.createdAt) >= cutoff);
  const revenue = periodOrders.reduce((sum, order) => sum + parseAmount(order.total), 0);
  const activePaymentOrders = orders.filter((order) => order.status !== "cancelled");
  const advancesReceived = activePaymentOrders.reduce((sum, order) => sum + getOrderPaymentSummary(order).advancePaid, 0);
  const outstandingBalance = activePaymentOrders.reduce((sum, order) => sum + getOrderPaymentSummary(order).balanceDue, 0);
  const ordersWithBalance = activePaymentOrders.filter((order) => getOrderPaymentSummary(order).balanceDue > 0);
  const productCosts = periodExpenses.filter((entry) => entry.type === "product").reduce((sum, entry) => sum + entry.amount, 0);
  const operatingCosts = periodExpenses.filter((entry) => entry.type === "operating").reduce((sum, entry) => sum + entry.amount, 0);
  const periodCommissionOrders = orders.filter((order) => isConfirmedOrder(order) && order.assignedEmployee && new Date(order.commissionEarnedAt ?? order.updatedAt ?? order.createdAt) >= cutoff);
  const salaryCosts = periodCommissionOrders.reduce((sum, order) => sum + calculateOrderCommission(order), 0);
  const expensesTotal = productCosts + operatingCosts + salaryCosts;
  const grossProfit = revenue - productCosts;
  const netProfit = revenue - expensesTotal;
  const bucketCount = Math.min(period, 14);
  const trend = Array.from({ length: bucketCount }, (_, index) => {
    const start = new Date(cutoff);
    const end = new Date(cutoff);
    start.setDate(cutoff.getDate() + Math.floor(index * period / bucketCount));
    end.setDate(cutoff.getDate() + Math.floor((index + 1) * period / bucketCount));
    if (end <= start) end.setDate(start.getDate() + 1);
    const key = localDateKey(start);
    const endKey = localDateKey(end);
    const bucketRevenue = periodOrders.filter((order) => {
      const created = new Date(order.createdAt);
      return created >= start && created < end;
    }).reduce((sum, order) => sum + parseAmount(order.total), 0);
    const bucketExpense = periodExpenses.filter((entry) => entry.date >= key && entry.date < endKey).reduce((sum, entry) => sum + entry.amount, 0);
    return { key, revenue: bucketRevenue, expense: bucketExpense };
  });
  const maxTrend = Math.max(1, ...trend.flatMap((entry) => [entry.revenue, entry.expense]));
  const storeDays = insights?.daily ?? [];
  const storeTrend = storeDays.length > 14 ? Array.from({ length: 14 }, (_, index) => {
    const start = Math.floor(index * storeDays.length / 14);
    const end = Math.floor((index + 1) * storeDays.length / 14);
    const bucket = storeDays.slice(start, Math.max(start + 1, end));
    return { date: bucket[0]?.date ?? "", visits: bucket.reduce((sum, entry) => sum + entry.visits, 0), orders: bucket.reduce((sum, entry) => sum + entry.orders, 0) };
  }) : storeDays;
  const maxStoreTrend = Math.max(1, ...storeTrend.flatMap((entry) => [entry.visits, entry.orders]));
  const productPerformance = products.map((product) => {
    const engagement = insights?.topProducts.find((entry) => entry.slug === product.slug);
    const soldItems = periodOrders.flatMap((order) => order.items).filter((item) => item.slug === product.slug);
    const piecesSold = soldItems.reduce((sum, item) => sum + item.quantity, 0);
    const productRevenue = soldItems.reduce((sum, item) => sum + (item.lineTotal ?? parseOrderPrice(item.price) * item.quantity), 0);
    const views = engagement?.views ?? 0;
    const adds = engagement?.adds ?? 0;
    return { product, views, adds, piecesSold, productRevenue, addRate: views ? adds / views * 100 : 0 };
  }).sort((a, b) => b.productRevenue - a.productRevenue || b.piecesSold - a.piecesSold || b.adds - a.adds).slice(0, 8);
  const storeFunnel = insights ? [
    { label: "Store visits", value: insights.visits },
    { label: "Product views", value: insights.productViews },
    { label: "Added to bag", value: insights.addToCart },
    { label: "Checkout starts", value: insights.checkoutStarts },
    { label: "Confirmed orders", value: insights.orders },
  ] : [];
  const maxFunnel = Math.max(1, ...storeFunnel.map((entry) => entry.value));

  return <section className="accounting-page">
    <div className="accounting-heading"><div><p className="accounting-eyebrow">Store performance - BIF</p><h2>Analytics</h2><p>Review store activity, shopping patterns, and product performance.</p></div><div className="flex flex-wrap items-center gap-2">{canViewFinance && <ExportCsvButton filename={`analytics-${period}-days`} headers={["Section", "Date", "Reference", "Name", "Category", "Type", "Full total BIF", "Advance paid BIF", "Balance due BIF", "Amount BIF"]} rows={[["Summary", "", "", "Confirmed revenue", "", "", "", "", "", revenue], ["Summary", "", "", "Advances received", "", "", "", "", "", advancesReceived], ["Summary", "", "", "Outstanding balance", "", "", "", "", "", outstandingBalance], ["Summary", "", "", "Recorded expenses", "", "", "", "", "", expensesTotal], ["Summary", "", "", "Gross profit", "", "", "", "", "", grossProfit], ["Summary", "", "", "Net profit", "", "", "", "", "", netProfit], ...activePaymentOrders.map((order) => { const payment = getOrderPaymentSummary(order); return ["Order payment", order.createdAt, order.id, order.customer?.name ?? "Customer", "", order.status, payment.total, payment.advancePaid, payment.balanceDue, ""]; }), ...expenses.map((entry) => ["Expense", entry.date, [`Orders: ${[entry.orderId, ...(entry.orderIds ?? [])].filter(Boolean).join("; ")}`, `Products: ${(entry.productSlugs ?? (entry.productSlug ? [entry.productSlug] : [])).map((slug) => `${slug} x ${entry.productQuantities?.[slug] ?? ((entry.productSlugs ?? [entry.productSlug]).length === 1 ? entry.quantity ?? 1 : 1)}`).join("; ")}`].filter((reference) => !reference.endsWith(": ")).join(" | "), entry.description, entry.category, entry.type, "", "", "", entry.amount])]} />}<ExportCsvButton filename={`store-growth-${period}-days`} headers={["Section", "Metric", "Value", "Product", "Category", "Views", "Bag adds", "Add rate %", "Pieces sold", "Confirmed revenue BIF"]} rows={[["Store", "Visits", insights?.visits ?? 0, "", "", "", "", "", "", ""], ["Store", "Unique visitors", insights?.uniqueVisitors ?? 0, "", "", "", "", "", "", ""], ["Store", "Product views", insights?.productViews ?? 0, "", "", "", "", "", "", ""], ["Store", "Added to bag", insights?.addToCart ?? 0, "", "", "", "", "", "", ""], ["Store", "Checkout starts", insights?.checkoutStarts ?? 0, "", "", "", "", "", "", ""], ["Store", "Confirmed orders", insights?.orders ?? 0, "", "", "", "", "", "", ""], ["Store", "Conversion rate %", insights?.conversionRate ?? 0, "", "", "", "", "", "", ""], ["Store", "Average order value BIF", insights?.averageOrderValue ?? 0, "", "", "", "", "", "", ""], ...productPerformance.map((entry) => ["Product", "Performance", "", entry.product.name, entry.product.category, entry.views, entry.adds, Number(entry.addRate.toFixed(1)), entry.piecesSold, entry.productRevenue])]} /><label className="accounting-period"><AdminIcon name="calendar" size={16}/><span>Reporting period</span><select aria-label="Analytics reporting period" value={period} onChange={(event) => onPeriodChange(Number(event.target.value) as 7 | 30 | 90)}><option value={7}>7 days</option><option value={30}>30 days</option><option value={90}>90 days</option></select></label></div></div>

    {canViewFinance && <div className="accounting-metrics">
      <article className="accounting-metric accounting-metric-revenue"><span className="accounting-metric-icon"><AdminIcon name="revenue"/></span><p>Confirmed revenue</p><strong>{bif(revenue)}</strong><small>{periodOrders.length} confirmed orders - full order value</small></article>
      <article className="accounting-metric"><span className="accounting-metric-icon"><AdminIcon name="accounting"/></span><p>Advances received</p><strong>{bif(advancesReceived)}</strong><small>Recorded on active orders</small></article>
      <article className="accounting-metric"><span className="accounting-metric-icon"><AdminIcon name="orders"/></span><p>Balance still due</p><strong>{bif(outstandingBalance)}</strong><small>{ordersWithBalance.length} active orders with a balance</small></article>
      <article className="accounting-metric"><span className="accounting-metric-icon"><AdminIcon name="expense"/></span><p>Recorded expenses</p><strong>{bif(expensesTotal)}</strong><small>{bif(productCosts)} product - {bif(operatingCosts)} operating - {bif(salaryCosts)} commissions</small></article>
      <article className="accounting-metric"><span className="accounting-metric-icon"><AdminIcon name="profit"/></span><p>Gross profit</p><strong className={grossProfit < 0 ? "accounting-negative" : ""}>{bif(grossProfit)}</strong><small>Revenue less product costs</small></article>
      <article className="accounting-metric accounting-metric-net"><span className="accounting-metric-icon"><AdminIcon name="accounting"/></span><p>Net profit</p><strong className={netProfit < 0 ? "accounting-negative" : ""}>{bif(netProfit)}</strong><small>Revenue less all recorded costs</small></article>
    </div>}

    {canViewFinance && <div className="accounting-main-grid">
      <section className="accounting-card accounting-trend-card"><div className="accounting-card-heading"><div><p>Performance</p><h3>Revenue & expenses</h3></div><div className="accounting-legend"><span><i className="accounting-legend-revenue"/>Revenue</span><span><i className="accounting-legend-expense"/>Expenses</span></div></div>
        {trend.length ? <div className="accounting-chart" role="img" aria-label={`Daily revenue and expenses for the last ${period} days`}>
          {trend.map((entry) => <div className="accounting-chart-day" key={entry.key} title={`${entry.key}: revenue ${bif(entry.revenue)}, expenses ${bif(entry.expense)}`}><div className="accounting-chart-bars"><span className="accounting-bar accounting-bar-revenue" style={{ height: `${Math.max(entry.revenue ? 6 : 2, entry.revenue / maxTrend * 100)}%` }}/><span className="accounting-bar accounting-bar-expense" style={{ height: `${Math.max(entry.expense ? 6 : 2, entry.expense / maxTrend * 100)}%` }}/></div><small>{new Date(`${entry.key}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</small></div>)}
        </div> : <div className="accounting-empty"><AdminIcon name="empty" size={22}/><p>No activity in this period yet.</p></div>}
      </section>
      <section className="accounting-card accounting-summary-card"><p className="accounting-card-kicker">Period summary</p><h3>Where money moved</h3><div className="accounting-summary-row"><span>Confirmed sales</span><strong>{bif(revenue)}</strong></div><div className="accounting-summary-row"><span>Product costs</span><strong>- {bif(productCosts)}</strong></div><div className="accounting-summary-row"><span>Operating costs</span><strong>- {bif(operatingCosts)}</strong></div><div className="accounting-summary-row"><span>Employee commissions</span><strong>- {bif(salaryCosts)}</strong></div><div className="accounting-summary-total"><span>Net result</span><strong className={netProfit < 0 ? "accounting-negative" : ""}>{bif(netProfit)}</strong></div><p className="accounting-disclaimer">Revenue includes confirmed, making, ready, and completed orders only. Cancelled orders are excluded from commissions; order expenses are shown in the Expenses page.</p></section>
    </div>}

    <section className="mt-4 space-y-4">
      <div className="accounting-card-heading"><div><p>Store growth</p><h3 className="mt-1 text-lg font-bold">Customer activity - last {insights?.periodDays ?? period} days</h3></div></div>
      {insights ? <>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <GrowthMetric label="Store visits" value={insights.visits.toLocaleString()} hint={`${insights.uniqueVisitors.toLocaleString()} unique visitors`}/>
          <GrowthMetric label="Product views" value={insights.productViews.toLocaleString()} hint="Catalog interest"/>
          <GrowthMetric label="Added to bag" value={insights.addToCart.toLocaleString()} hint={`${insights.productViews ? (insights.addToCart / insights.productViews * 100).toFixed(1) : "0.0"}% of product views`}/>
          <GrowthMetric label="Checkout starts" value={insights.checkoutStarts.toLocaleString()} hint="Customers ready to order"/>
          <GrowthMetric label="Conversion rate" value={`${insights.conversionRate.toFixed(1)}%`} hint={`${insights.orders} confirmed orders`}/>
        </div>
        <div className="grid gap-4 xl:grid-cols-2">
          <section className="accounting-card"><div className="accounting-card-heading"><div><p>Traffic & sales</p><h3>Daily visits and confirmed orders</h3></div><div className="accounting-legend"><span><i className="accounting-legend-revenue"/>Visits</span><span><i className="accounting-legend-expense"/>Orders</span></div></div>
            {storeTrend.length ? <div className="accounting-chart" role="img" aria-label="Daily store visits and confirmed orders">{storeTrend.map((entry) => <div className="accounting-chart-day" key={entry.date} title={`${entry.date}: ${entry.visits} visits, ${entry.orders} orders`}><div className="accounting-chart-bars"><span className="accounting-bar accounting-bar-revenue" style={{ height: `${Math.max(entry.visits ? 5 : 1, entry.visits / maxStoreTrend * 100)}%` }}/><span className="accounting-bar accounting-bar-expense" style={{ height: `${Math.max(entry.orders ? 5 : 1, entry.orders / maxStoreTrend * 100)}%` }}/></div><small>{new Date(`${entry.date}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</small></div>)}</div> : <div className="accounting-empty"><p>No store traffic events in this period yet.</p></div>}
          </section>
          <section className="accounting-card"><div className="accounting-card-heading"><div><p>Shopping funnel</p><h3>From discovery to order</h3></div></div><div className="mt-5 space-y-4">{storeFunnel.map((entry) => <div key={entry.label}><div className="mb-1.5 flex items-center justify-between gap-3 text-xs"><span className="text-[#17231f]/65">{entry.label}</span><strong>{entry.value.toLocaleString()}</strong></div><div className="h-2 overflow-hidden rounded-full bg-[#f0f0eb]"><div className="h-full rounded-full bg-[#8a744f]" style={{ width: `${entry.value / maxFunnel * 100}%` }}/></div></div>)}<p className="pt-1 text-[10px] leading-5 text-[#17231f]/45">Stages count tracked events, while confirmed orders come from order records. Use this to spot where shopping interest drops.</p></div></section>
        </div>
        <section className="accounting-card"><div className="accounting-card-heading"><div><p>Product performance</p><h3>Best performers by sales</h3><p className="mt-1 text-xs text-[#17231f]/50">Ranked by confirmed product revenue, then pieces sold and add-to-bag activity.</p></div><span className="accounting-ledger-count">Top {productPerformance.length} products</span></div>
          {productPerformance.length ? <div className="mt-4 space-y-4">{productPerformance.map((entry, index) => { const barMaximum = Math.max(1, ...productPerformance.map((item) => item.productRevenue)); return <article key={entry.product.slug} className="grid gap-2 sm:grid-cols-[2rem_minmax(10rem,1fr)_minmax(8rem,1.4fr)_auto] sm:items-center"><strong className="text-xs text-[#8a744f]">{String(index + 1).padStart(2, "0")}</strong><div className="min-w-0"><strong className="block truncate text-xs">{entry.product.name}</strong><span className="text-[10px] text-[#17231f]/45">{entry.views} views - {entry.adds} bag adds - {entry.piecesSold} pieces sold</span></div><div className="h-2 overflow-hidden rounded-full bg-[#f0f0eb]"><div className="h-full rounded-full bg-[#10261f]" style={{ width: `${entry.productRevenue / barMaximum * 100}%` }}/></div><div className="text-left sm:text-right"><strong className="text-xs">{bif(entry.productRevenue)}</strong><span className="ml-2 text-[10px] text-[#17231f]/45">{entry.addRate.toFixed(1)}% add rate</span></div></article>; })}</div> : <div className="accounting-empty"><p>No product sales are available for this period.</p></div>}
        </section>
        <section className="grid gap-4 xl:grid-cols-2">
          <section className="accounting-card"><div className="accounting-card-heading"><div><p>Storefront discovery</p><h3>Most viewed pages</h3></div></div><div className="mt-3 divide-y divide-[#17231f]/[.06]">{insights.topPages.slice(0, 6).map((page) => <div key={page.path} className="flex items-center justify-between gap-3 py-3 text-xs"><span className="truncate">{page.path}</span><strong>{page.views.toLocaleString()} views</strong></div>)}</div></section>
          <section className="accounting-card"><div className="accounting-card-heading"><div><p>Order health</p><h3>Average order value</h3></div></div><strong className="mt-5 block text-3xl font-bold">{bif(insights.averageOrderValue)}</strong><p className="mt-2 text-xs text-[#17231f]/50">Based on {insights.orders} confirmed orders during this period, totaling {bif(insights.productRevenue)} in product revenue.</p><div className="mt-5 flex flex-wrap gap-2"><span className="rounded-full bg-[#f1f3ef] px-3 py-2 text-[10px] font-semibold">{insights.clicks.toLocaleString()} tracked clicks</span><span className="rounded-full bg-[#f1f3ef] px-3 py-2 text-[10px] font-semibold">{insights.uniqueVisitors.toLocaleString()} unique visitors</span></div></section>
        </section>
      </> : <div className="accounting-card"><p className="text-sm font-bold">{analyticsError ? "Store analytics could not be loaded." : "Store analytics are unavailable for this account."}</p><p className="mt-1 text-xs text-[#17231f]/50">{analyticsError || "The account needs analytics access to see traffic, funnel and product performance reports."}</p>{onRetryAnalytics && <button type="button" onClick={onRetryAnalytics} className="admin-table-action mt-3">Retry analytics</button>}</div>}
    </section>

    {canViewFinance && <section className="accounting-card mt-4"><div className="accounting-card-heading"><div><p>Order payments</p><h3>Advances and balances</h3></div><div className="flex items-center gap-3"><span className="accounting-ledger-count">{activePaymentOrders.length} active orders</span><ExportCsvButton filename="order-payments" headers={["Order ID", "Date", "Customer", "Status", "Full total BIF", "Advance paid BIF", "Balance due BIF"]} rows={activePaymentOrders.map((order) => { const payment = getOrderPaymentSummary(order); return [order.id, order.createdAt, order.customer?.name, order.status, payment.total, payment.advancePaid, payment.balanceDue]; })}/></div></div><div className="overflow-x-auto"><table className="admin-data-table min-w-[680px]"><thead><tr><th>Order</th><th>Customer</th><th>Full total</th><th>Advance paid</th><th>Balance due</th></tr></thead><tbody>{activePaymentOrders.map((order) => { const payment = getOrderPaymentSummary(order); return <tr key={order.id}><td>#{order.id.slice(0, 8)}<span className="admin-table-secondary">{new Date(order.createdAt).toLocaleDateString()}</span></td><td>{order.customer?.name || "Customer"}</td><td>{bif(payment.total)}</td><td>{bif(payment.advancePaid)}</td><td className="font-bold">{bif(payment.balanceDue)}</td></tr>; })}</tbody></table>{activePaymentOrders.length === 0 && <div className="accounting-empty"><p>No active orders yet.</p></div>}</div></section>}
  </section>;
}

function GrowthMetric({ label, value, hint }: { label: string; value: string; hint: string }) {
  return <article className="accounting-metric"><p>{label}</p><strong>{value}</strong><small>{hint}</small></article>;
}


