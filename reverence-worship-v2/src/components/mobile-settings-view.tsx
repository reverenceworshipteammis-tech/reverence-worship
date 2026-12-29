"use client";

import { Bell, CalendarClock, CalendarRange, ExternalLink, KeyRound, ShieldCheck, UserRound, Wrench, type LucideIcon } from "lucide-react";
import { useState } from "react";

type PushStatus = "idle" | "enabled" | "unsupported" | "unavailable";

export function MobileSettingsView({ pushStatus, pushBusy, onEnablePush }: { pushStatus: PushStatus; pushBusy: boolean; onEnablePush: () => Promise<boolean> }) {
  const sections: Array<[string, string, LucideIcon, string]> = [["Access", "Registration and account access", UserRound, "access"], ["Period", "Current working period", CalendarRange, "period"], ["Security", "Password and session policies", KeyRound, "security"], ["Probation", "Default probation settings", CalendarClock, "probation"], ["Notifications", "Notification types, channels, and recipients", Bell, "notifications"], ["Maintenance", "Email delivery and system maintenance", Wrench, "maintenance"]];
  const [activeSection, setActiveSection] = useState("access");
  const selected = sections.find((section) => section[3] === activeSection) ?? sections[0];
  const notificationTypes = ["Account updates", "Security alerts", "Announcements", "Permission requests", "Forms", "Join requests", "Probation", "Tasks", "Finance", "System alerts", "Birthday wishes"];
  return <div className="space-y-3">
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="text-base font-bold text-slate-900">Settings</h2>
      <p className="mt-1 text-xs text-slate-500">Manage your Reverence app preferences.</p>
    </section>
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-full bg-blue-50 text-blue-700"><Bell className="size-5" /></span><div className="flex-1"><p className="text-sm font-semibold">Notifications</p><p className="text-xs text-slate-500">Receive important account and ministry updates.</p></div><span className={`text-xs font-semibold ${pushStatus === "enabled" ? "text-emerald-600" : "text-slate-500"}`}>{pushStatus === "enabled" ? "Enabled" : "Off"}</span></div>
      {pushStatus !== "enabled" ? <button disabled={pushBusy || pushStatus === "unsupported"} onClick={() => void onEnablePush()} className="mt-3 w-full rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{pushBusy ? "Enabling…" : pushStatus === "unsupported" ? "Not supported on this device" : "Enable notifications"}</button> : null}
    </section>
    <section className="rounded-2xl border border-slate-200 bg-white p-2 shadow-sm"><div className="grid grid-cols-3 gap-1">{sections.map(([label, , Icon, section]) => <button key={section} onClick={() => setActiveSection(section)} className={`flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-[10px] font-semibold ${activeSection === section ? "bg-blue-600 text-white" : "text-slate-600"}`}><Icon className="size-4" />{label}</button>)}</div><div className="mt-3 rounded-xl bg-slate-50 p-3"><p className="text-sm font-bold">{selected[0]}</p><p className="mt-1 text-xs text-slate-500">{selected[1]}</p><a href={`/admin/settings#${selected[3]}`} className="mt-3 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white">Open {selected[0]} settings <ExternalLink className="size-3" /></a></div></section>
    {activeSection === "notifications" ? <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><h3 className="text-sm font-bold">Notification Types</h3><div className="mt-2 divide-y divide-slate-100">{notificationTypes.map((type) => <div key={type} className="flex items-center justify-between py-2.5 text-sm"><span>{type}</span><span className="rounded-full bg-emerald-100 px-2 py-1 text-[10px] font-semibold text-emerald-700">Managed</span></div>)}</div><p className="mt-3 text-xs text-slate-500">Use the full System Settings page to enable channels, edit templates, and select recipients.</p></section> : null}
    <section className="rounded-2xl border border-blue-200 bg-blue-50 p-4 shadow-sm"><div className="flex items-center gap-3"><ShieldCheck className="size-5 text-blue-700" /><span className="flex-1"><b className="block text-sm text-blue-900">Full System Settings</b><small className="text-xs text-blue-700">Edit and save all settings with website validation</small></span><a href="/admin/settings" aria-label="Open full system settings"><ExternalLink className="size-4 text-blue-600" /></a></div></section>
      <a href="/admin/profile" className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><UserRound className="size-5 text-blue-700" /><span className="flex-1"><b className="block text-sm">Profile settings</b><small className="text-xs text-slate-500">Update your account details</small></span><ExternalLink className="size-4 text-slate-400" /></a>
  </div>;
}
