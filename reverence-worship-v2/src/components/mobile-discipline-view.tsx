"use client";

import { MobileSearch } from "./mobile-search";
import { useMemo, useState } from "react";
import { BarChart3, CalendarCheck, CheckCircle2, ClipboardCheck, ListTodo, LoaderCircle, Plus, Save, Settings, UserRoundCheck, Users } from "lucide-react";
import { kigaliDateKey } from "@/lib/calendar-date";

export type MobileDisciplineData = {
  capabilities: { view: boolean; mark_attendance: boolean; complete_attendance: boolean; record_discipline: boolean; complete_discipline: boolean; resolve_discipline: boolean; manage_action_plans: boolean; view_probation: boolean; settings_attendance: boolean; settings_discipline: boolean; settings_permissions: boolean };
  members: Array<{ id: number; name: string; email: string; include_in_attendance: boolean; include_in_discipline: boolean; allow_permission_requests: boolean }>;
  attendance: Array<{ date: string; session_type: string; completed: boolean; records: Array<{ id: number; user_id: number; user_name: string; status: string; on_time: boolean; communicated: boolean; late_minutes: number; notes: string | null }> }>;
  sessions: Array<{ date: string; title: string; attendance_session_type: string | null; completed: boolean }>;
  records: Array<{ id: number; user_id: number; user_name: string; title: string; description: string | null; points: number; type: string | null; status: string; date: string; recorded_by: string | null; resolved_by: string | null; resolved_at: string | null; resolved_notes: string | null }>;
  action_plans: Array<{ id: number; title: string; description: string | null; due_date: string; status: string; priority: string; progress: number; tasks: Array<{ id: number; title: string; deadline: string | null; progress: number; status: string }> }>;
  probations: Array<{ id: number; member: string; assigned_admin: string; state: string; expected_end_date: string; summary: string | null }>;
};

type Props = { data: MobileDisciplineData | null; busy: boolean; onSave: (body: unknown) => Promise<boolean>; onResolve: (id: number, notes: string) => Promise<boolean>; onOpenPermissions: () => void };

export function MobileDisciplineView({ data, busy, onSave, onResolve, onOpenPermissions }: Props) {
  const [section, setSection] = useState<"overview" | "attendance" | "permission" | "records" | "plans" | "settings" | "probation">("overview");
  const [memberQuery, setMemberQuery] = useState("");
  const [openAttendance, setOpenAttendance] = useState(false);
  const [openDiscipline, setOpenDiscipline] = useState(false);
  const [date, setDate] = useState(kigaliDateKey());
  const [sessionType, setSessionType] = useState("Sunday Service");
  const [attendanceDetails, setAttendanceDetails] = useState<Record<number, { present: boolean; onTime: boolean; communicated: boolean; discipline: boolean }>>({});
  const [title, setTitle] = useState("Discipline Session");
  const [attendanceKey, setAttendanceKey] = useState("");
  const [behaviour, setBehaviour] = useState<Record<number, "good" | "bad">>({});
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [error, setError] = useState("");
  const [settings, setSettings] = useState<Record<number, { attendance: boolean; discipline: boolean; permission: boolean }>>({});

  const completedAttendance = useMemo(() => (data?.attendance ?? []).filter((item) => item.completed), [data]);
  const currentAttendance = completedAttendance.find((item) => `${item.date}|${item.session_type}` === attendanceKey);
  const attendanceMembers = (data?.members ?? []).filter((member) => member.include_in_attendance);
  const visibleAttendanceMembers = attendanceMembers.filter((member) => member.name.toLowerCase().includes(memberQuery.trim().toLowerCase()));
  const attendanceCounts = attendanceMembers.reduce((counts, member) => {
    const detail = attendanceDetails[member.id] ?? { present: false, onTime: false, communicated: false, discipline: false };
    if (detail.present) detail.onTime ? counts.present += 1 : counts.late += 1;
    else counts.absent += 1;
    return counts;
  }, { present: 0, late: 0, absent: 0, permit: 0 });

  if (!data) return <div className="grid min-h-40 place-items-center text-sm text-slate-500"><LoaderCircle className="size-5 animate-spin" /></div>;

  async function saveAttendance(complete: boolean) {
    const records = attendanceMembers.map((member) => {
      const detail = attendanceDetails[member.id] ?? { present: false, onTime: false, communicated: false, discipline: false };
      return { user_id: member.id, status: detail.present ? (detail.onTime ? "present" : "late") : "absent", on_time: detail.onTime, communicated: detail.communicated, discipline_points: detail.discipline ? 1 : 0 };
    });
    setError("");
    const ok = await onSave({ action: complete ? "complete-attendance" : "save-attendance", date, session_type: sessionType, records });
    if (ok) { setOpenAttendance(false); setAttendanceDetails({}); }
  }

  async function saveDiscipline(complete: boolean) {
    if (!currentAttendance) { setError("Choose a completed attendance session."); return; }
    const records = currentAttendance.records.filter((item) => item.status === "present").map((item) => ({ user_id: item.user_id, behaviour: behaviour[item.user_id] ?? "good", description: notes[item.user_id] || undefined }));
    if (!records.length) { setError("The selected attendance session has no present members."); return; }
    setError("");
    const ok = await onSave({ action: complete ? "complete-discipline" : "save-discipline", date: currentAttendance.date, title, attendance_session_type: currentAttendance.session_type, records });
    if (ok) { setOpenDiscipline(false); setBehaviour({}); setNotes({}); }
  }

  async function saveSettings() {
    const members = data?.members.map((member) => ({ id: member.id, include_in_attendance: settings[member.id]?.attendance ?? member.include_in_attendance, include_in_discipline: settings[member.id]?.discipline ?? member.include_in_discipline, allow_permission_requests: settings[member.id]?.permission ?? member.allow_permission_requests })) ?? [];
    setError("");
    const ok = await onSave({ action: "save-settings", members });
    if (ok) setSettings({});
  }

  function exportAttendance() {
    const rows = attendanceMembers.map((member) => {
      const detail = attendanceDetails[member.id] ?? { present: false, onTime: false, communicated: false, discipline: false };
      return [member.name, detail.present ? "Yes" : "No", detail.onTime ? "Yes" : "No", detail.communicated ? "Yes" : "No", detail.discipline ? "Yes" : "No"];
    });
    const csv = [["Member", "Present", "Time", "Comm.", "Disc."], ...rows].map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `attendance-${date}-${sessionType.replaceAll(/\s+/g, "-").toLowerCase()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return <div className="space-y-4">
    <div role="group" aria-label="Discipline sections" className="flex flex-wrap gap-1 rounded-2xl bg-slate-200/70 p-1 text-xs font-semibold">{([
      { id: "overview", label: "Overview", Icon: BarChart3 }, { id: "attendance", label: "Attendance", Icon: CalendarCheck }, { id: "permission", label: "Requests", Icon: ClipboardCheck }, { id: "records", label: "Records", Icon: ClipboardCheck }, { id: "plans", label: "Plans", Icon: ListTodo }, { id: "settings", label: "Settings", Icon: Settings }, { id: "probation", label: "Probation", Icon: UserRoundCheck },
    ] as const).filter((item) => item.id !== "probation" || data.capabilities.view_probation).map(({ id, label, Icon }) => <button key={id} aria-pressed={section === id} onClick={() => { setSection(id); setMemberQuery(""); }} className={`inline-flex min-h-11 grow basis-[84px] min-[375px]:basis-[78px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 ${section === id ? "bg-blue-700 text-white shadow-sm" : "text-slate-700"}`}><Icon className="size-3.5" />{label}</button>)}</div>
    {error ? <p className="rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-700">{error}</p> : null}

    {section === "overview" ? <div className="space-y-3"><h2 className="text-sm font-bold text-blue-950">Recent attendance</h2>{!data.attendance.length ? <Empty icon={<CalendarCheck />} text="No attendance sessions yet." /> : null}{data.attendance.slice(0, 3).map((item) => <article key={`${item.date}-${item.session_type}`} className="rounded-2xl border border-slate-200 bg-white p-3"><b className="text-sm">{item.session_type}</b><p className="mt-1 text-xs text-slate-500">{item.date} · {item.records.filter((record) => record.status === "present").length} present · {item.completed ? "Completed" : "Draft"}</p></article>)}</div> : section === "permission" ? <div className="rounded-2xl border border-blue-100 bg-blue-50 p-4"><ClipboardCheck className="size-6 text-blue-700" /><b className="mt-2 block text-sm">Permission Requests</b><p className="mt-1 text-xs leading-5 text-slate-600">Open the dedicated mobile request area to submit, review, approve, reject, or delete requests according to your role.</p><button onClick={onOpenPermissions} className="mt-3 rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold text-white">Open Permission Requests</button></div> : section === "plans" ? <div className="space-y-2">{data.capabilities.manage_action_plans ? data.action_plans.map((plan) => <article key={plan.id} className="rounded-2xl border border-slate-200 bg-white p-3.5"><div className="flex justify-between gap-2"><b className="text-sm">{plan.title}</b><span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">{plan.progress}%</span></div><p className="mt-1 text-xs text-slate-500">Due {plan.due_date} · {plan.tasks.length} tasks</p><div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-blue-600" style={{ width: `${plan.progress}%` }} /></div>{plan.tasks.slice(0, 3).map((task) => <p key={task.id} className="mt-2 text-xs text-slate-600">• {task.title} {task.deadline ? `— ${task.deadline}` : ""}</p>)}</article>) : <Empty icon={<ListTodo />} text="Your role cannot manage Discipline action plans." />}{data.capabilities.manage_action_plans && !data.action_plans.length ? <Empty icon={<ListTodo />} text="No Discipline action plans yet." /> : null}</div> : section === "settings" ? <div className="space-y-3">{!(data.capabilities.settings_attendance || data.capabilities.settings_discipline || data.capabilities.settings_permissions) ? <Empty icon={<Settings />} text="Your role cannot change Discipline settings." /> : <><p className="text-xs leading-5 text-slate-500">Choose which members are included in each Discipline feature. Your role controls which switches you can change.</p><div className="max-h-[55vh] space-y-2 overflow-y-auto">{data.members.map((member) => { const current = settings[member.id] ?? { attendance: member.include_in_attendance, discipline: member.include_in_discipline, permission: member.allow_permission_requests }; return <article key={member.id} className="rounded-2xl border border-slate-200 bg-white p-3"><b className="text-sm">{member.name}</b><div className="mt-2 grid grid-cols-3 gap-1 text-[10px] font-semibold">{data.capabilities.settings_attendance ? <Toggle label="Attendance" checked={current.attendance} onClick={() => setSettings((all) => ({ ...all, [member.id]: { ...current, attendance: !current.attendance } }))} /> : null}{data.capabilities.settings_discipline ? <Toggle label="Records" checked={current.discipline} onClick={() => setSettings((all) => ({ ...all, [member.id]: { ...current, discipline: !current.discipline } }))} /> : null}{data.capabilities.settings_permissions ? <Toggle label="Requests" checked={current.permission} onClick={() => setSettings((all) => ({ ...all, [member.id]: { ...current, permission: !current.permission } }))} /> : null}</div></article>; })}</div><button disabled={busy} onClick={() => void saveSettings()} className="w-full rounded-xl bg-blue-600 py-2.5 text-sm font-bold text-white disabled:opacity-50">Save member settings</button></>}</div> : section === "probation" ? <div className="space-y-2">{data.probations.map((item) => <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-3.5"><div className="flex justify-between gap-2"><b className="text-sm">{item.member}</b><span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">{item.state}</span></div><p className="mt-1 text-xs text-slate-500">Review by {item.expected_end_date} · Assigned to {item.assigned_admin}</p>{item.summary ? <p className="mt-2 text-xs text-slate-600">{item.summary}</p> : null}</article>)}{!data.probations.length ? <Empty icon={<UserRoundCheck />} text="No active probation members." /> : null}</div> : section === "attendance" ? <>
      <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="flex items-start justify-between gap-3"><div><h2 className="text-base font-bold text-slate-900">Mark Attendance</h2><p className="mt-1 text-xs text-slate-500">{sessionType} · {date}</p></div>{(data.capabilities.mark_attendance || data.capabilities.complete_attendance) ? <button onClick={() => setOpenAttendance(true)} className="rounded-lg bg-blue-600 px-2.5 py-1.5 text-[11px] font-bold text-white">Start session</button> : null}</div>
        <div className="mt-3 grid grid-cols-4 gap-1.5 text-center text-[10px]">{([['Present', attendanceCounts.present, 'bg-blue-50 text-blue-700'], ['Late', attendanceCounts.late, 'bg-amber-50 text-amber-700'], ['Absent', attendanceCounts.absent, 'bg-rose-50 text-rose-700'], ['Permit', attendanceCounts.permit, 'bg-emerald-50 text-emerald-700']] as const).map(([label, count, colors]) => <div key={label} className={`rounded-lg px-1.5 py-2 ${colors}`}><span className="block">{label}</span><b className="mt-0.5 block text-sm">{count}</b></div>)}</div>
      </div>
      {openAttendance ? <div className="fixed inset-0 z-[80] grid place-items-end bg-slate-950/45 sm:place-items-center sm:p-4"><div className="flex max-h-[95dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:max-w-lg sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2"><div><h3 className="text-sm font-bold text-slate-900">Mark Attendance</h3><p className="mt-0.5 text-[11px] text-slate-500">{sessionType} · {date}</p></div><button type="button" onClick={() => setOpenAttendance(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Close attendance"><span className="text-xl leading-none">×</span></button></div>
        <div className="space-y-3 overflow-y-auto bg-slate-50 p-3.5">
        <div className="grid grid-cols-4 gap-1.5 text-center text-[9px]"><div className="rounded-lg bg-blue-50 px-1 py-1.5 text-blue-700">Present<b className="block text-sm">{attendanceCounts.present}</b></div><div className="rounded-lg bg-amber-50 px-1 py-1.5 text-amber-700">Late<b className="block text-sm">{attendanceCounts.late}</b></div><div className="rounded-lg bg-rose-50 px-1 py-1.5 text-rose-700">Absent<b className="block text-sm">{attendanceCounts.absent}</b></div><div className="rounded-lg bg-emerald-50 px-1 py-1.5 text-emerald-700">Permit<b className="block text-sm">{attendanceCounts.permit}</b></div></div>
        <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2"><label className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Session date<input aria-label="Session date" type="date" value={date} onChange={(event) => setDate(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-2 text-sm font-normal normal-case tracking-normal text-slate-900" /></label><label className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Session name<input value={sessionType} onChange={(event) => setSessionType(event.target.value)} placeholder="Session name" className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-2 text-sm font-normal normal-case tracking-normal text-slate-900" /></label></div>
        <div className="flex items-center gap-2"><div className="min-w-0 flex-1"><MobileSearch label="Search user" value={memberQuery} onChange={setMemberQuery} /></div><button type="button" onClick={exportAttendance} className="mt-5 rounded-lg bg-blue-600 px-3 py-2 text-[11px] font-bold text-white">Export</button></div>
        <p className="border-b border-slate-300 pb-2 text-[11px] font-semibold text-slate-600">Members Attendance</p>
        <div className="max-h-[48vh] space-y-2 overflow-y-auto">
          {visibleAttendanceMembers.map((member) => { const detail = attendanceDetails[member.id] ?? { present: false, onTime: false, communicated: false, discipline: false }; const update = (patch: Partial<typeof detail>) => setAttendanceDetails((current) => ({ ...current, [member.id]: { ...detail, ...patch } })); return <article key={member.id} className="rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm"><div className="flex items-center justify-between gap-2"><b className="min-w-0 truncate text-[12px] text-slate-900">{member.name}</b><span className="text-[9px] font-semibold text-slate-400">Pts {detail.discipline ? 1 : 0}</span></div><div className="mt-2 grid grid-cols-4 gap-1"><AttendanceChoice label="Present" active={detail.present} tone="blue" onClick={() => update({ present: !detail.present })} /><AttendanceChoice label="Time" active={detail.onTime} tone="amber" onClick={() => update({ onTime: !detail.onTime })} /><AttendanceChoice label="Comm." active={detail.communicated} tone="green" onClick={() => update({ communicated: !detail.communicated })} /><AttendanceChoice label="Disc." active={detail.discipline} tone="rose" onClick={() => update({ discipline: !detail.discipline })} /></div></article>; })}
          {!visibleAttendanceMembers.length ? <p className="py-6 text-center text-xs text-slate-500">No members found.</p> : null}
        </div>
        <p className="text-[11px] text-slate-500">{attendanceMembers.length} members included in this session.</p>
        </div>
        <div className="flex gap-1.5 border-t border-slate-200 bg-white p-2"><button type="button" onClick={() => setOpenAttendance(false)} className="flex-1 rounded-lg border border-slate-400 bg-white py-2 text-[11px] font-semibold text-slate-600">Close</button><button disabled={busy || !data.capabilities.complete_attendance} onClick={() => void saveAttendance(true)} className="flex-[1.5] rounded-lg bg-emerald-600 py-2 text-[11px] font-bold text-white disabled:opacity-40"><CheckCircle2 className="mr-1 inline size-3" />Complete Session</button><button disabled={busy || !data.capabilities.mark_attendance} onClick={() => void saveAttendance(false)} className="flex-[1.3] rounded-lg bg-blue-600 py-2 text-[11px] font-bold text-white disabled:opacity-40"><Save className="mr-1 inline size-3" />Save Changes</button></div>
      </div></div> : null}
      <div className="space-y-2">{data.attendance.map((item) => <article key={`${item.date}-${item.session_type}`} className="rounded-2xl border border-slate-200 bg-white p-3.5"><div className="flex justify-between gap-2"><div><b className="text-sm">{item.session_type}</b><p className="mt-0.5 text-xs text-slate-500">{item.date} · {item.records.filter((record) => record.status === "present").length}/{item.records.length} present</p></div><span className={`h-fit rounded-full px-2 py-0.5 text-[10px] font-bold ${item.completed ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>{item.completed ? "Completed" : "Draft"}</span></div></article>)}{!data.attendance.length ? <Empty icon={<Users />} text="No attendance sessions yet." /> : null}</div>
    </> : <>
      {(data.capabilities.record_discipline || data.capabilities.complete_discipline) ? <button onClick={() => setOpenDiscipline((value) => !value)} className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold text-white"><Plus className="size-4" />{openDiscipline ? "Close discipline form" : "Record discipline"}</button> : null}
      {openDiscipline ? <div className="space-y-3 rounded-2xl border border-blue-100 bg-blue-50/40 p-3.5"><input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Discipline session title" className="w-full rounded-xl border border-slate-200 bg-white p-2 text-sm" /><select value={attendanceKey} onChange={(event) => setAttendanceKey(event.target.value)} className="w-full rounded-xl border border-slate-200 bg-white p-2 text-sm"><option value="">Select completed attendance</option>{completedAttendance.map((item) => <option key={`${item.date}|${item.session_type}`} value={`${item.date}|${item.session_type}`}>{item.date} — {item.session_type}</option>)}</select>{currentAttendance ? <div className="max-h-64 space-y-2 overflow-y-auto rounded-xl bg-white p-2">{currentAttendance.records.filter((item) => item.status === "present").map((item) => <div key={item.user_id} className="border-b border-slate-100 py-2 last:border-0"><b className="block text-sm">{item.user_name}</b><div className="mt-1 flex gap-2"><select value={behaviour[item.user_id] ?? "good"} onChange={(event) => setBehaviour((current) => ({ ...current, [item.user_id]: event.target.value as "good" | "bad" }))} className="rounded-lg border border-slate-200 p-1 text-xs"><option value="good">Good</option><option value="bad">Needs follow-up</option></select><input value={notes[item.user_id] ?? ""} onChange={(event) => setNotes((current) => ({ ...current, [item.user_id]: event.target.value }))} placeholder="Note (optional)" className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2 text-xs" /></div></div>)}</div> : null}<div className="flex gap-2"><button disabled={busy || !data.capabilities.record_discipline} onClick={() => void saveDiscipline(false)} className="flex-1 rounded-xl border border-blue-200 bg-white py-2 text-xs font-bold text-blue-700 disabled:opacity-40">Save</button><button disabled={busy || !data.capabilities.complete_discipline} onClick={() => void saveDiscipline(true)} className="flex-1 rounded-xl bg-emerald-600 py-2 text-xs font-bold text-white disabled:opacity-40">Complete</button></div></div> : null}
      <div className="space-y-2">{data.records.map((item) => <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-3.5"><div className="flex justify-between gap-2"><div><b className="text-sm">{item.user_name}</b><p className="mt-0.5 text-xs text-slate-500">{item.title} · {item.date}</p></div><span className={`h-fit rounded-full px-2 py-0.5 text-[10px] font-bold ${item.status === "resolved" ? "bg-emerald-100 text-emerald-700" : item.type === "positive" ? "bg-blue-100 text-blue-700" : "bg-amber-100 text-amber-700"}`}>{item.status === "resolved" ? "Resolved" : item.type === "positive" ? "Good" : "Open"}</span></div>{item.description ? <p className="mt-2 text-xs text-slate-600">{item.description}</p> : null}{item.status !== "resolved" && data.capabilities.resolve_discipline ? <button disabled={busy} onClick={() => void onResolve(item.id, "Resolved from mobile app.")} className="mt-2 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-700 disabled:opacity-50">Resolve</button> : null}</article>)}{!data.records.length ? <Empty icon={<ClipboardCheck />} text="No discipline records yet." /> : null}</div>
    </>}
  </div>;
}

function Empty({ icon, text }: { icon: React.ReactNode; text: string }) { return <div className="grid place-items-center gap-2 rounded-2xl border border-dashed border-slate-200 py-9 text-sm text-slate-500"><span className="text-slate-300">{icon}</span>{text}</div>; }


function Toggle({ label, checked, onClick }: { label: string; checked: boolean; onClick: () => void }) { return <button type="button" onClick={onClick} className={`rounded-lg px-1.5 py-2 ${checked ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{label}<span className="ml-1">{checked ? "On" : "Off"}</span></button>; }

function AttendanceChoice({ label, active, tone, onClick }: { label: string; active: boolean; tone: "blue" | "amber" | "rose" | "green"; onClick: () => void }) {
  const tones = {
    blue: active ? "border-blue-200 bg-blue-100 text-blue-800" : "border-slate-100 bg-slate-50 text-slate-500",
    amber: active ? "border-amber-200 bg-amber-100 text-amber-800" : "border-slate-100 bg-slate-50 text-slate-500",
    rose: active ? "border-rose-200 bg-rose-100 text-rose-800" : "border-slate-100 bg-slate-50 text-slate-500",
    green: active ? "border-emerald-200 bg-emerald-100 text-emerald-800" : "border-slate-100 bg-slate-50 text-slate-500",
  };
  return <button type="button" onClick={onClick} aria-pressed={active} className={`rounded-lg border px-1 py-2 text-[10px] font-semibold ${tones[tone]}`}><span className="block">{label}</span><span className="mt-1 block rounded bg-white/70 px-1 py-0.5 text-[10px] font-bold">{active ? "Yes" : "No"}</span></button>;
}
