"use client";

import { Bell, ExternalLink, ShieldCheck, UserRound } from "lucide-react";

type PushStatus = "idle" | "enabled" | "unsupported" | "unavailable";

export function MobileSettingsView({ pushStatus, pushBusy, onEnablePush }: { pushStatus: PushStatus; pushBusy: boolean; onEnablePush: () => Promise<boolean> }) {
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
      <a href="/admin/settings" className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><ShieldCheck className="size-5 text-blue-700" /><span className="flex-1"><b className="block text-sm">System Settings</b><small className="text-xs text-slate-500">Notifications, periods, and account policies</small></span><ExternalLink className="size-4 text-slate-400" /></a>
      <a href="/admin/profile" className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><UserRound className="size-5 text-blue-700" /><span className="flex-1"><b className="block text-sm">Profile settings</b><small className="text-xs text-slate-500">Update your account details</small></span><ExternalLink className="size-4 text-slate-400" /></a>
    </section>
  </div>;
}
