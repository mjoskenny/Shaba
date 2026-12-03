import type { FormEvent } from "react";
import type { AdminPermission, TeamRole } from "../../lib/api";

type Props = {
  email: string;
  password: string;
  role: TeamRole;
  permissions: AdminPermission[];
  editing: boolean;
  busy: boolean;
  onEmailChange: (email: string) => void;
  onPasswordChange: (password: string) => void;
  onRoleChange: (role: TeamRole) => void;
  onPermissionsChange: (permissions: AdminPermission[]) => void;
  commissionRateBif: number;
  onCommissionRateChange: (rate: number) => void;
  onClose: () => void;
  onSave: (event: FormEvent<HTMLFormElement>) => void;
};
const permissionOptions: Array<[AdminPermission, string, string]> = [
  ["orders.read", "View orders", "Read customer and fulfillment details."],
  ["orders.manage", "Manage orders", "Create, edit, update and delete orders."],
  ["products.read", "View catalog", "View products and categories."],
  ["products.manage", "Manage catalog", "Create, edit and delete catalog items."],
  ["content.manage", "Manage content", "Edit homepage placements and brand stories."],
  ["analytics.read", "View analytics", "View store performance and conversion reports."],
  ["accounting.read", "View accounting", "Review revenue, costs, and expense records."],
  ["accounting.manage", "Manage accounting", "Record and remove business expenses."],
];
const permissionGroups: Array<{ title: string; permissions: AdminPermission[] }> = [
  { title: "Orders and customers", permissions: ["orders.read", "orders.manage"] },
  { title: "Catalog", permissions: ["products.read", "products.manage"] },
  { title: "Store content", permissions: ["content.manage"] },
  { title: "Analytics", permissions: ["analytics.read"] },
  { title: "Accounting", permissions: ["accounting.read", "accounting.manage"] },
];
const presets: Record<TeamRole, AdminPermission[]> = {
  employee: [], order_manager: ["orders.read", "orders.manage"], catalog_manager: ["products.read", "products.manage"],
  content_manager: ["content.manage"], analyst: ["orders.read", "products.read", "analytics.read"], custom: [],
};
const roleLabel = (role: TeamRole) => role === "employee" ? "sales associate" : role.replaceAll("_", " ");
export default function TeamEditorModal(props: Props) {
  const toggle = (permission: AdminPermission) => props.onPermissionsChange(props.permissions.includes(permission) ? props.permissions.filter((item) => item !== permission) : [...props.permissions, permission]);
  const updateRole = (role: TeamRole) => { props.onRoleChange(role); props.onPermissionsChange(presets[role]); };
  return <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#10261f]/60 p-3 backdrop-blur-sm sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) props.onClose(); }}><section role="dialog" aria-modal="true" aria-label={props.editing ? "Edit team member" : "Invite teammate"} className="max-h-[94vh] w-full max-w-xl overflow-y-auto rounded-3xl bg-[#fbfbf8] shadow-2xl"><header className="sticky top-0 z-10 flex items-center justify-between border-b border-[#17231f]/[.08] bg-[#fbfbf8]/95 px-5 py-4 backdrop-blur sm:px-7"><div><p className="text-[9px] font-bold uppercase tracking-[.18em] text-[#8a744f]">SHABA - ACCESS CONTROL</p><h2 className="mt-1 text-lg font-bold">{props.editing ? "Edit team permissions" : "Invite teammate"}</h2></div><button type="button" onClick={props.onClose} aria-label="Close" className="grid size-9 place-items-center rounded-full bg-[#f0efe9] text-xl">x</button></header>
    <form onSubmit={props.onSave} className="p-5 sm:p-7"><label className="block text-[9px] font-bold uppercase tracking-[.13em] text-[#17231f]/65">Team email<input required type="email" disabled={props.editing} value={props.email} onChange={(event) => props.onEmailChange(event.target.value)} className="admin-input disabled:bg-[#f1f0eb]" placeholder="name@example.com"/></label>{!props.editing && <><label className="mt-5 block text-[9px] font-bold uppercase tracking-[.13em] text-[#17231f]/65">Set initial password<input required minLength={8} type="password" autoComplete="new-password" value={props.password} onChange={(event) => props.onPasswordChange(event.target.value)} className="admin-input" placeholder="At least 8 characters"/></label><p className="mt-2 text-[10px] leading-5 text-[#17231f]/45">Set a temporary password and share it with the teammate securely. They can sign in immediately.</p></>}<label className="mt-5 block text-[9px] font-bold uppercase tracking-[.13em] text-[#17231f]/65">Role<select value={props.role} onChange={(event) => updateRole(event.target.value as TeamRole)} className="admin-input"><option value="employee">Sales associate</option><option value="order_manager">Order manager</option><option value="catalog_manager">Catalog manager</option><option value="content_manager">Content manager</option><option value="analyst">Analyst</option><option value="custom">Custom permissions</option></select></label>
        {!props.editing && <p className="mt-2 text-[10px] leading-5 text-[#17231f]/45">Set a temporary password and share it with the teammate securely. Do not send it through email or chat.</p>}
      <div className="mt-6 rounded-2xl border border-[#17231f]/[.07] bg-[#f4f5f2] p-4"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-[9px] font-bold uppercase tracking-[.13em] text-[#8a744f]">Access permissions</p><p className="mt-1 text-xs font-semibold">{props.role === "custom" ? "Choose access for this teammate" : `Base ${roleLabel(props.role)} access · add or remove permissions below`}</p></div><span className="rounded-full bg-white px-3 py-1.5 text-[10px] font-bold">{props.permissions.length} permissions</span></div></div><div className="mt-3 space-y-4">{permissionGroups.map((group) => <section key={group.title} className="rounded-2xl border border-[#17231f]/[.07] bg-white p-3.5"><h3 className="mb-2 text-[9px] font-bold uppercase tracking-[.13em] text-[#8a744f]">{group.title}</h3><div className="space-y-2">{group.permissions.map((permission) => { const [, title, description] = permissionOptions.find(([key]) => key === permission)!; return <label key={permission} className="flex cursor-pointer items-start gap-3 rounded-xl border border-[#17231f]/[.07] p-3 hover:border-[#8a744f]/50"><input type="checkbox" checked={props.permissions.includes(permission)} onChange={() => toggle(permission)} className="mt-0.5 size-4 accent-[#10261f]"/><span><b className="block text-xs">{title}</b><span className="mt-1 block text-[10px] text-[#17231f]/50">{description}</span></span></label>; })}</div></section>)}</div><p className="mt-3 text-[10px] leading-5 text-[#17231f]/45">Team permissions cannot grant access to manage the team or change store ownership.</p>
      {props.role === "employee" && <label className="mt-5 block text-[9px] font-bold uppercase tracking-[.13em] text-[#17231f]/65">Commission per pair sold (BIF)<input required type="number" min="0" step="1" max="100000000" value={props.commissionRateBif} onChange={(event) => props.onCommissionRateChange(Number(event.target.value))} className="admin-input"/></label>}
      <div className="mt-7 flex justify-end gap-3 border-t border-[#17231f]/[.07] pt-5"><button type="button" onClick={props.onClose} className="rounded-xl border border-[#17231f]/10 px-4 py-3 text-xs font-bold">Cancel</button><button disabled={props.busy} className="rounded-xl bg-[#10261f] px-5 py-3 text-xs font-bold text-white disabled:opacity-50">{props.busy ? "Saving..." : props.editing ? "Save permissions" : "Send invitation"}</button></div>
    </form>
  </section></div>;
}

