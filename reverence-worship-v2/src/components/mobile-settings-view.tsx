"use client";

import { Bell, CalendarClock, CalendarRange, ExternalLink, KeyRound, ShieldCheck, UserRound, Wrench, type LucideIcon } from "lucide-react";

type PushStatus = "idle" | "enabled" | "unsupported" | "unavailable";

export function MobileSettingsView({ pushStatus, pushBusy, onEnablePush }: { pushStatus: PushStatus; pushBusy: boolean; onEnablePush: () => Promise<boolean> }) {
  const sections: Array<[string, string, LucideIcon, string]> = [["Access", "Registration and account access", UserRound, "access"], ["Period", "Current working period", CalendarRange, "period"], ["Security", "Password and session policies", KeyRound, "security"], ["Probation", "Default probation settings", CalendarClock, "probation"], ["Notifications", "Notification types, channels, and recipients", Bell, "notifications"], ["Maintenance", "Email delivery and system maintenance", Wrench, "maintenance"]];
  return <div className="space-y-3">
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="text-base font-bold text-slate-900">Settings</h2>
      <p className="mt-1 text-xs text-slate-500">Manage your Reverence app preferences.</p>
    </section>
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-full bg-blue-50 text-blue-700"><Bell className="size-5" /></span><div className="flex-1"><p className="text-sm font-semibold">Notifications</p><p className="text-xs text-slate-500">Receive important account and ministry updates.</p></div><span className={`text-xs font-semibold ${pushStatus === "enabled" ? "text-emerald-600" : "text-slate-500"}`}>{pushStatus === "enabled" ? "Enabled" : "Off"}</span></div>
      {pushStatus !== "enabled" ? <button disabled={pushBusy || pushStatus === "unsupported"} onClick={() => void onEnablePush()} className="mt-3 w-full rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{pushBusy ? "Enabling…" : pushStatus === "unsupported" ? "Not supported on this device" : "Enable notifications"}</button> : null}
    </section>
    <section className="grid gap-2">
      {sections.map(([label, description, Icon, section]) => <a key={section} href={`/admin/settings#${section}`} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><span className="grid size-10 place-items-center rounded-full bg-blue-50 text-blue-700"><Icon className="size-5" /></span><span className="flex-1"><b className="block text-sm">{label}</b><small className="text-xs text-slate-500">{description}</small></span><ExternalLink className="size-4 text-slate-400" /></a>)}
      <a href="/admin/settings" className="flex items-center gap-3 rounded-2xl border border-blue-200 bg-blue-50 p-4 shadow-sm"><ShieldCheck className="size-5 text-blue-700" /><span className="flex-1"><b className="block text-sm text-blue-900">Open full System Settings</b><small className="text-xs text-blue-700">Edit and save all settings with website validation</small></span><ExternalLink className="size-4 text-blue-600" /></a>
      <a href="/admin/profile" className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><UserRound className="size-5 text-blue-700" /><span className="flex-1"><b className="block text-sm">Profile settings</b><small className="text-xs text-slate-500">Update your account details</small></span><ExternalLink className="size-4 text-slate-400" /></a>
    </section>
  </div>;
}
