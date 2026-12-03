import { useEffect, useState, type FormEvent } from "react";
import type { PayrollSettings, TeamAccountSettings } from "../../lib/api";
import AdminIcon from "./AdminIcon";

type Props = {
  isOwner: boolean;
  settings: PayrollSettings;
  accountSettings: TeamAccountSettings;
  busy: boolean;
  onSaveDefault: (settings: PayrollSettings) => Promise<void>;
  onSaveAccountSettings: (settings: TeamAccountSettings) => Promise<void>;
  onChangePassword: (password: string) => Promise<void>;
};
const bif = (value: number) => `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value)} BIF`;

export default function SettingsPanel({ isOwner, settings, accountSettings, busy, onSaveDefault, onSaveAccountSettings, onChangePassword }: Props) {
  const [defaultRate, setDefaultRate] = useState(String(settings.defaultCommissionBif));
  const [preferences, setPreferences] = useState(accountSettings);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => { setDefaultRate(String(settings.defaultCommissionBif)); }, [settings.defaultCommissionBif]);
  useEffect(() => { setPreferences(accountSettings); }, [accountSettings]);

  const saveDefault = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const rate = Number(defaultRate);
    if (!Number.isSafeInteger(rate) || rate < 0 || rate > 100_000_000) { setError("Enter a whole-number amount between 0 and 100,000,000 BIF."); return; }
    setError(""); setNotice(""); await onSaveDefault({ defaultCommissionBif: rate });
  };
  const savePreferences = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError(""); setNotice("");
    try { await onSaveAccountSettings(preferences); setNotice("Your preferences are saved."); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to save preferences."); }
  };
  const updatePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError(""); setNotice("");
    if (password.length < 8) { setError("Use at least 8 characters for your password."); return; }
    if (password !== confirmPassword) { setError("The passwords do not match."); return; }
    try { await onChangePassword(password); setPassword(""); setConfirmPassword(""); setNotice("Your password was updated."); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to update password."); }
  };

  return <section className="space-y-5">
    <header><p className="text-[9px] font-bold uppercase tracking-[.18em] text-[#8a744f]">Workspace preferences</p><h2 className="mt-2 text-3xl font-bold tracking-tight">Settings</h2><p className="mt-2 text-sm text-[#17231f]/55">Manage your account security and personal workspace preferences.</p></header>
    <section className="max-w-3xl rounded-2xl border border-[#17231f]/[.07] bg-white p-5 sm:p-7"><span className="grid size-10 place-items-center rounded-xl bg-[#f4efe2] text-[#8a744f]"><AdminIcon name="team" size={18}/></span><h3 className="mt-4 text-lg font-bold">Change password</h3><p className="mt-1 text-xs leading-5 text-[#17231f]/55">Choose a unique password with at least 8 characters. Your current session will stay signed in.</p><form onSubmit={(event) => void updatePassword(event)} className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-[9px] font-bold uppercase tracking-[.12em] text-[#17231f]/60">New password<input autoComplete="new-password" className="admin-input" type="password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required/></label><label className="text-[9px] font-bold uppercase tracking-[.12em] text-[#17231f]/60">Confirm password<input autoComplete="new-password" className="admin-input" type="password" minLength={8} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required/></label><div className="sm:col-span-2"><button disabled={busy} className="rounded-xl bg-[#10261f] px-5 py-3 text-xs font-bold text-white disabled:opacity-50">Update password</button></div></form></section>
    <section className="max-w-3xl rounded-2xl border border-[#17231f]/[.07] bg-white p-5 sm:p-7"><span className="grid size-10 place-items-center rounded-xl bg-[#f4efe2] text-[#8a744f]"><AdminIcon name="accounting" size={18}/></span><h3 className="mt-4 text-lg font-bold">Workspace preferences</h3><p className="mt-1 text-xs leading-5 text-[#17231f]/55">These preferences apply to your team account.</p><form onSubmit={(event) => void savePreferences(event)} className="mt-4 space-y-3">{([["emailNotifications", "Email notifications", "Receive account and workspace email updates."], ["compactTables", "Compact tables", "Use tighter spacing in admin tables."], ["sessionAlerts", "Security alerts", "Show alerts when this account signs in or changes security settings."]] as const).map(([key, label, help]) => <label key={key} className="flex items-start gap-3 rounded-xl border border-[#17231f]/[.07] p-4"><input className="mt-0.5 accent-[#10261f]" type="checkbox" checked={preferences[key]} onChange={(event) => setPreferences((current) => ({ ...current, [key]: event.target.checked }))}/><span><b className="block text-xs">{label}</b><span className="mt-1 block text-[10px] text-[#17231f]/50">{help}</span></span></label>)}<button disabled={busy} className="rounded-xl bg-[#10261f] px-5 py-3 text-xs font-bold text-white disabled:opacity-50">Save preferences</button></form></section>
    {isOwner && <section className="max-w-3xl rounded-2xl border border-[#17231f]/[.07] bg-white p-5 sm:p-7"><span className="grid size-10 place-items-center rounded-xl bg-[#f4efe2] text-[#8a744f]"><AdminIcon name="accounting" size={18}/></span><h3 className="mt-4 text-lg font-bold">Default sales associate commission</h3><p className="mt-1 text-xs leading-5 text-[#17231f]/55">Used for sales associate accounts without an individual rate. Current default: {bif(settings.defaultCommissionBif)} per pair sold. Eligible orders with older saved snapshots are recalculated using their saved rate per pair.</p><form onSubmit={(event) => void saveDefault(event)} className="mt-4 flex flex-wrap items-end gap-3"><label className="min-w-52 flex-1 text-[9px] font-bold uppercase tracking-[.12em] text-[#17231f]/60">Default rate (BIF per pair sold)<input className="admin-input" type="number" min="0" max="100000000" step="1" value={defaultRate} onChange={(event) => setDefaultRate(event.target.value)} required/></label><button disabled={busy} className="rounded-xl bg-[#10261f] px-5 py-3 text-xs font-bold text-white disabled:opacity-50">Save default</button></form></section>}
    {(error || notice) && <p role={error ? "alert" : "status"} className={`text-xs ${error ? "text-red-700" : "text-emerald-800"}`}>{error || notice}</p>}
  </section>;
}
