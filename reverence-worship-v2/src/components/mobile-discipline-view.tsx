"use client";

import { groupDisciplineRecords } from "@/lib/discipline-history";
import type { PermissionRequestItem } from "./mobile-permission-view";
import { MobileSearch } from "./mobile-search";
import { useMemo, useState } from "react";
import { ChevronDown, CheckCircle2, ClipboardCheck, LoaderCircle, Plus, Save, UserRoundCheck, Users } from "lucide-react";
import { kigaliDateKey } from "@/lib/calendar-date";

export type MobileDisciplineData = {
  capabilities: { view: boolean; mark_attendance: boolean; complete_attendance: boolean; record_discipline: boolean; complete_discipline: boolean; resolve_discipline: boolean; delete_discipline: boolean; view_probation: boolean };
  members: Array<{ id: number; name: string; email: string; include_in_attendance: boolean; include_in_discipline: boolean; allow_permission_requests: boolean }>;
  attendance: Array<{ date: string; session_type: string; completed: boolean; records: Array<{ id: number; user_id: number; user_name: string; status: string; on_time: boolean; communicated: boolean; discipline_points: number; late_minutes: number; notes: string | null }> }>;
  sessions: Array<{ date: string; title: string; attendance_session_type: string | null; completed: boolean }>;
  records: Array<{ id: number; user_id: number; user_name: string; title: string; description: string | null; points: number; type: string | null; status: string; date: string; recorded_by: string | null; resolved_by: string | null; resolved_at: string | null; resolved_notes: string | null }>;
  probations: Array<{ id: number; member: string; assigned_admin: string; state: string; start_date: string; expected_end_date: string; days_remaining: number; overdue: boolean; summary: string | null; monitoring: { attendance: { total: number; present: number; late: number; rate: number }; communication: { total: number; communicated: number; rate: number }; discipline: { total: number; positive: number; unresolved: number; rate: number }; permissions: { total: number; pending: number }; needs_attention: boolean; attention_reasons: string[] } | null }>;
};

function approvedMembers(permissions: PermissionRequestItem[], date: string) {
  return new Set(permissions.filter((item) =>
    item.status === "approved" && item.start_date <= date && date <= item.end_date
  ).map((item) => item.user_id));
}

type Props = { permissions: PermissionRequestItem[]; data: MobileDisciplineData | null; busy: boolean; onSave: (body: unknown) => Promise<boolean>; permissionView: React.ReactNode };

export function MobileDisciplineView({ data, busy, onSave, permissions, permissionView }: Props) {
  const [section, setSection] = useState<DisciplineSection>("attendance");
  const [memberQuery, setMemberQuery] = useState("");
  const [probationQuery, setProbationQuery] = useState("");
  const [openAttendance, setOpenAttendance] = useState(false);
  const [openDiscipline, setOpenDiscipline] = useState(false);
  const [date, setDate] = useState(kigaliDateKey());
  const [sessionType, setSessionType] = useState("Sunday Service");
  const [draft, setDraft] = useState<MobileDisciplineData["attendance"][number] | null>(null);
  const [attendanceDetails, setAttendanceDetails] = useState<Record<number, { present: boolean; onTime: boolean; communicated: boolean; discipline: number; excused: boolean; lateMinutes: number; notes?: string }>>({});
  const [title, setTitle] = useState("Discipline Session");
  const [attendanceKey, setAttendanceKey] = useState("");
  const [behaviour, setBehaviour] = useState<Record<number, "good" | "bad">>({});
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [error, setError] = useState("");

  const completedAttendance = useMemo(() => (data?.attendance ?? []).filter((item) => item.completed), [data]);
  const currentAttendance = completedAttendance.find((item) => `${item.date}|${item.session_type}` === attendanceKey);
  const attendanceMembers = draft?.records.length
    ? draft.records.map((record) => ({ id: record.user_id, name: record.user_name }))
    : (data?.members ?? []).filter((member) => member.include_in_attendance);
  const visibleAttendanceMembers = attendanceMembers.filter((member) => member.name.toLowerCase().includes(memberQuery.trim().toLowerCase()));
  const visibleProbations = (data?.probations ?? []).filter((item) => item.member.toLowerCase().includes(probationQuery.trim().toLowerCase()));
  const emptyDetail = { present: false, onTime: false, communicated: false, discipline: 0, excused: false, lateMinutes: 0, notes: undefined };
  const permits = useMemo(() => approvedMembers(permissions, date), [permissions, date]);
  const attendanceCounts = attendanceMembers.reduce((counts, member) => {
    const detail = attendanceDetails[member.id] ?? emptyDetail;
    const permitted = detail.excused || permits.has(member.id);
    if (permitted) counts.permit++;
    if (detail.present) detail.onTime ? counts.present += 1 : counts.late += 1;
    else if (!permitted) counts.absent++;
    return counts;
  }, { present: 0, late: 0, absent: 0, permit: 0 });

  if (!data) return <div className="grid min-h-40 place-items-center text-sm text-slate-500"><LoaderCircle className="size-5 animate-spin" /></div>;
  if (section === "permission") {
    return (
      <>
        <MobileDisciplineNav active={section} onNavigate={setSection} data={data} />
        {permissionView}
      </>
    );
  }
  function openSession(session: MobileDisciplineData["attendance"][number] | null) {
    if (session && draft?.date === session.date && draft.session_type === session.session_type) {
      setMemberQuery("");
      setOpenAttendance(true);
      return;
    }
    setDraft(session);
    setDate(session?.date ?? kigaliDateKey());
    setSessionType(session?.session_type ?? "Sunday Service");
    setAttendanceDetails(Object.fromEntries((session?.records ?? []).map((record) => [record.user_id, {
      present: record.status === "present" || record.status === "late",
      onTime: record.status !== "late" && record.on_time,
      communicated: record.communicated,
      discipline: record.discipline_points ?? 0,
      excused: record.status === "excused",
      lateMinutes: record.late_minutes,
      notes: record.notes ?? undefined,
    }])));
    setMemberQuery("");
    setError("");
    setOpenAttendance(true);
  }

  async function saveAttendance(complete: boolean) {
    const records = attendanceMembers.map((member) => {
      const detail = attendanceDetails[member.id] ?? emptyDetail;
      return { user_id: member.id, status: detail.present ? (detail.onTime ? "present" : "late") : detail.excused ? "excused" : "absent", late_minutes: detail.lateMinutes, notes: detail.notes, on_time: detail.onTime, communicated: detail.communicated, discipline_points: detail.discipline };
    });
    setError("");
    const ok = await onSave({ action: complete ? "complete-attendance" : "save-attendance", date, session_type: sessionType, records });
    if (ok) { setOpenAttendance(false); setDraft(null); setAttendanceDetails({}); setDate(kigaliDateKey()); setSessionType("Sunday Service"); }
  }

  async function saveDiscipline(complete: boolean) {
    if (!currentAttendance) { setError("Choose a completed attendance session."); return; }
    const records = currentAttendance.records.filter((item) => item.status === "present").map((item) => ({ user_id: item.user_id, behaviour: behaviour[item.user_id] ?? "good", description: notes[item.user_id] || undefined }));
    if (!records.length) { setError("The selected attendance session has no present members."); return; }
    setError("");
    const ok = await onSave({ action: complete ? "complete-discipline" : "save-discipline", date: currentAttendance.date, title, attendance_session_type: currentAttendance.session_type, records });
    if (ok) { setOpenDiscipline(false); setBehaviour({}); setNotes({}); }
  }

  return <div className="space-y-4"><MobileDisciplineNav active={section} onNavigate={setSection} data={data} />
    {error ? <p className="rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-700">{error}</p> : null}
    {section === "probation" ? <div className="rounded-2xl border border-blue-100 bg-blue-50 p-3"><div className="flex gap-2"><a href="/admin/probation" className="flex-1 rounded-lg bg-blue-700 px-2.5 py-2 text-center text-[11px] font-bold text-white">Enroll member</a></div><input value={probationQuery} onChange={(event) => setProbationQuery(event.target.value)} placeholder="Search probation members..." className="mt-2.5 w-full rounded-lg border border-blue-200 bg-white px-3 py-2 text-xs text-slate-800" /></div> : null}
    {section === "probation" ? <div className="space-y-2">{data.probations.map((item) => item.monitoring ? <article key={`monitor-${item.id}`} className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm"><div className="flex items-center justify-between gap-2"><b className="text-sm text-slate-900">{item.member}</b><span className={`rounded-full px-2 py-1 text-[10px] font-bold ${item.overdue ? "bg-rose-100 text-rose-700" : "bg-blue-100 text-blue-700"}`}>{item.overdue ? "Review overdue" : `${item.days_remaining} days left`}</span></div><div className="mt-2 grid gap-1.5"><ProbationScore label="Attendance" rate={item.monitoring.attendance.rate} detail={`${item.monitoring.attendance.present}/${item.monitoring.attendance.total} present · ${item.monitoring.attendance.late} late`} /><ProbationScore label="Communication" rate={item.monitoring.communication.rate} detail={`${item.monitoring.communication.communicated}/${item.monitoring.communication.total} communicated`} /><ProbationScore label="Discipline" rate={item.monitoring.discipline.rate} detail={`${item.monitoring.discipline.positive}/${item.monitoring.discipline.total} positive · ${item.monitoring.discipline.unresolved} unresolved`} /></div>{item.monitoring.permissions.total ? <p className="mt-2 text-[11px] text-slate-500">Permissions: {item.monitoring.permissions.pending} pending of {item.monitoring.permissions.total}</p> : null}{item.monitoring.needs_attention ? <p className="mt-2 rounded-lg bg-rose-50 p-2 text-[11px] font-semibold text-rose-700">Needs attention: {item.monitoring.attention_reasons.join(", ")}</p> : null}</article> : null)}</div> : null}

    {section === "probation" ? <div className="space-y-2">{data.probations.map((item) => <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-3.5"><div className="flex justify-between gap-2"><b className="text-sm">{item.member}</b><span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">{item.state}</span></div><p className="mt-1 text-xs text-slate-500">Review by {item.expected_end_date} · Assigned to {item.assigned_admin}</p>{item.summary ? <p className="mt-2 text-xs text-slate-600">{item.summary}</p> : null}</article>)}{!data.probations.length ? <Empty icon={<UserRoundCheck />} text="No active probation members." /> : null}</div> : section === "attendance" ? <>
      <AttendanceDashboard permissions={permissions} data={data} busy={busy} draft={draft && {
        ...draft,
        records: draft.records.map((record) => {
          const detail = attendanceDetails[record.user_id];
          return detail ? {
            ...record,
            status: detail.present ? "present" : detail.excused ? "excused" : "absent",
            on_time: detail.onTime,
            communicated: detail.communicated,
            discipline_points: detail.discipline,
          } : record;
        }),
      }}
        onResume={openSession} onStart={() => draft ? openSession(null) : setOpenAttendance(true)} />
      {openAttendance ? <div className="fixed inset-0 z-[80] grid place-items-end bg-slate-950/45 sm:place-items-center sm:p-4"><div className="flex max-h-[95dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:max-w-lg sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2"><div><h3 className="text-sm font-bold text-slate-900">Mark Attendance</h3><p className="mt-0.5 text-[11px] text-slate-500">{sessionType} · {date}</p></div><button type="button" onClick={() => setOpenAttendance(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Close attendance"><span className="text-xl leading-none">×</span></button></div>
        <div className="space-y-3 overflow-y-auto bg-slate-50 p-3.5">
        <div className="grid grid-cols-4 gap-1.5 text-center text-[9px]"><div className="rounded-lg bg-blue-50 px-1 py-1.5 text-blue-700">Present<b className="block text-sm">{attendanceCounts.present}</b></div><div className="rounded-lg bg-amber-50 px-1 py-1.5 text-amber-700">Late<b className="block text-sm">{attendanceCounts.late}</b></div><div className="rounded-lg bg-rose-50 px-1 py-1.5 text-rose-700">Absent<b className="block text-sm">{attendanceCounts.absent}</b></div><div className="rounded-lg bg-emerald-50 px-1 py-1.5 text-emerald-700">Permit<b className="block text-sm">{attendanceCounts.permit}</b></div></div>
        <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2"><label className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Session date<input disabled={!!draft} aria-label="Session date" type="date" value={date} onChange={(event) => setDate(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-2 text-sm font-normal normal-case tracking-normal text-slate-900" /></label><label className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Session name<input disabled={!!draft} value={sessionType} onChange={(event) => setSessionType(event.target.value)} placeholder="Session name" className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-2 text-sm font-normal normal-case tracking-normal text-slate-900" /></label></div>
        <MobileSearch label="Search user" value={memberQuery} onChange={setMemberQuery} />
        <p className="border-b border-slate-300 pb-2 text-[11px] font-semibold text-slate-600">Members Attendance</p>
        <div className="max-h-[48vh] space-y-2 overflow-y-auto">
          {visibleAttendanceMembers.map((member) => { const detail = attendanceDetails[member.id] ?? emptyDetail; const update = (patch: Partial<typeof detail>) => setAttendanceDetails((current) => ({ ...current, [member.id]: { ...detail, ...patch } })); return <article key={member.id} className="rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm"><div className="flex items-center justify-between gap-2"><b className="min-w-0 truncate text-[12px] text-slate-900">{member.name}</b>{detail.excused || permits.has(member.id) ? <span className="ml-auto rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-800">Permit</span> : null}<span className="text-[9px] font-semibold text-slate-400">Pts {Number(detail.present) + Number(detail.onTime) + Number(detail.communicated)}</span></div><div className="mt-2 grid grid-cols-3 gap-1"><AttendanceChoice label="Present" active={detail.present} tone="blue" onClick={() => update({ present: !detail.present })} /><AttendanceChoice label="Time" active={detail.onTime} tone="amber" onClick={() => update({ onTime: !detail.onTime })} /><AttendanceChoice label="Comm." active={detail.communicated} tone="green" onClick={() => update({ communicated: !detail.communicated })} /></div></article>; })}
          {!visibleAttendanceMembers.length ? <p className="py-6 text-center text-xs text-slate-500">No members found.</p> : null}
        </div>
        <p className="text-[11px] text-slate-500">{attendanceMembers.length} members included in this session.</p>
        </div>
        <div className="flex gap-1.5 border-t border-slate-200 bg-white p-2"><button type="button" onClick={() => setOpenAttendance(false)} className="flex-1 rounded-lg border border-slate-400 bg-white py-2 text-[11px] font-semibold text-slate-600">Close</button><button disabled={busy || !data.capabilities.complete_attendance} onClick={() => void saveAttendance(true)} className="flex-[1.5] rounded-lg bg-emerald-600 py-2 text-[11px] font-bold text-white disabled:opacity-40"><CheckCircle2 className="mr-1 inline size-3" />Complete Session</button><button disabled={busy || !data.capabilities.mark_attendance} onClick={() => void saveAttendance(false)} className="flex-[1.3] rounded-lg bg-blue-600 py-2 text-[11px] font-bold text-white disabled:opacity-40"><Save className="mr-1 inline size-3" />Save Changes</button></div>
      </div></div> : null}
    </> : <>
      {(data.capabilities.record_discipline || data.capabilities.complete_discipline) ? <button onClick={() => setOpenDiscipline((value) => !value)} className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold text-white"><Plus className="size-4" />{openDiscipline ? "Close discipline form" : "Record discipline"}</button> : null}
      {openDiscipline ? <div className="space-y-3 rounded-2xl border border-blue-100 bg-blue-50/40 p-3.5"><input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Discipline session title" className="w-full rounded-xl border border-slate-200 bg-white p-2 text-sm" /><select value={attendanceKey} onChange={(event) => setAttendanceKey(event.target.value)} className="w-full rounded-xl border border-slate-200 bg-white p-2 text-sm"><option value="">Select completed attendance</option>{completedAttendance.map((item) => <option key={`${item.date}|${item.session_type}`} value={`${item.date}|${item.session_type}`}>{item.date} — {item.session_type}</option>)}</select>{currentAttendance ? <div className="max-h-64 space-y-2 overflow-y-auto rounded-xl bg-white p-2">{currentAttendance.records.filter((item) => item.status === "present").map((item) => <div key={item.user_id} className="border-b border-slate-100 py-2 last:border-0"><b className="block text-sm">{item.user_name}</b><div className="mt-1 flex gap-2"><select value={behaviour[item.user_id] ?? "good"} onChange={(event) => setBehaviour((current) => ({ ...current, [item.user_id]: event.target.value as "good" | "bad" }))} className="rounded-lg border border-slate-200 p-1 text-xs"><option value="good">Good</option><option value="bad">Needs follow-up</option></select><input value={notes[item.user_id] ?? ""} onChange={(event) => setNotes((current) => ({ ...current, [item.user_id]: event.target.value }))} placeholder="Note (optional)" className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2 text-xs" /></div></div>)}</div> : null}<div className="flex gap-2"><button disabled={busy || !data.capabilities.record_discipline} onClick={() => void saveDiscipline(false)} className="flex-1 rounded-xl border border-blue-200 bg-white py-2 text-xs font-bold text-blue-700 disabled:opacity-40">Save</button><button disabled={busy || !data.capabilities.complete_discipline} onClick={() => void saveDiscipline(true)} className="flex-1 rounded-xl bg-emerald-600 py-2 text-xs font-bold text-white disabled:opacity-40">Complete</button></div></div> : null}
      <DisciplineHistory data={data} busy={busy} onSave={onSave} />
    </>}
  </div>;
}

function Empty({ icon, text }: { icon: React.ReactNode; text: string }) { return <div className="grid place-items-center gap-2 rounded-2xl border border-dashed border-slate-200 py-9 text-sm text-slate-500"><span className="text-slate-300">{icon}</span>{text}</div>; }


function AttendanceChoice({ label, active, tone, onClick }: { label: string; active: boolean; tone: "blue" | "amber" | "rose" | "green"; onClick: () => void }) {
  const tones = {
    blue: active ? "border-blue-200 bg-blue-100 text-blue-800" : "border-slate-100 bg-slate-50 text-slate-500",
    amber: active ? "border-amber-200 bg-amber-100 text-amber-800" : "border-slate-100 bg-slate-50 text-slate-500",
    rose: active ? "border-rose-200 bg-rose-100 text-rose-800" : "border-slate-100 bg-slate-50 text-slate-500",
    green: active ? "border-emerald-200 bg-emerald-100 text-emerald-800" : "border-slate-100 bg-slate-50 text-slate-500",
  };
  return <button type="button" onClick={onClick} aria-pressed={active} className={`rounded-lg border px-1 py-2 text-[10px] font-semibold ${tones[tone]}`}><span className="block">{label}</span><span className="mt-1 block rounded bg-white/70 px-1 py-0.5 text-[10px] font-bold">{active ? "Yes" : "No"}</span></button>;
}

function ProbationScore({ label, rate, detail }: { label: string; rate: number; detail: string }) {
  const good = rate >= 80;
  return <div className={`rounded-lg border px-2 py-1.5 ${good ? "border-emerald-100 bg-emerald-50" : "border-rose-100 bg-rose-50"}`}><div className="flex items-center justify-between gap-2"><span className="text-[11px] font-semibold text-slate-600">{label}</span><b className={`text-xs ${good ? "text-emerald-700" : "text-rose-700"}`}>{rate}%</b></div><p className="mt-0.5 text-[10px] text-slate-500">{detail}</p></div>;
}

type DisciplineSection = "attendance" | "permission" | "records" | "probation";
type DisciplineNavigation = {
  data: MobileDisciplineData;
  onNavigate: (section: DisciplineSection) => void;
};

function MobileDisciplineNav({ active, onNavigate, data }: DisciplineNavigation & { active: DisciplineSection }) {
  const items = [
    { id: "attendance", label: "Attendance" },
    { id: "permission", label: "Permissions" },
    { id: "records", label: "Discipline" },
    { id: "probation", label: "Probation" },
  ] as const;
  const visible = items.filter((item) => item.id !== "probation" || data.capabilities.view_probation);
  const tab = (current: boolean) => `flex min-h-12 items-center justify-center gap-1 border-b-2 text-xs font-semibold min-[400px]:text-sm ${current ? "border-blue-600 text-blue-700" : "border-transparent text-slate-600"}`;
  return (
    <nav aria-label="Discipline navigation" className="mb-4 rounded-2xl border border-slate-200 bg-white px-2 shadow-sm">
      <div className="flex justify-around gap-1">
        {visible.map(({ id, label }) => (
          <button key={id} type="button" onClick={() => onNavigate(id)}
            aria-current={active === id ? "page" : undefined} className={tab(active === id)}>
            {label}
          </button>
        ))}
      </div>
    </nav>
  );
}


type AttendanceSession = MobileDisciplineData["attendance"][number];

function DisciplineHistory({ data, busy, onSave }: Pick<Props, "busy" | "onSave"> & { data: MobileDisciplineData }) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const recent = groupDisciplineRecords(data.records, (record) => record.date);
  const states = new Map(data.sessions.map((session) => [session.date + "__" + session.title, session]));

  return (
    <section className="grid gap-3 text-blue-950">
      <h2 className="text-base font-bold tracking-tight">Recent discipline sessions</h2>
      {!recent.length && <Empty icon={<ClipboardCheck />} text="No discipline records yet." />}
      {recent.map((session) => {
        const { key, good, bad, percent } = session;
        const open = expanded === key;
        const state = states.get(key);
        const target = { date: session.date, title: session.title };
        function deleteSession() {
          const count = session.records.length;
          if (!window.confirm(`Delete the entire session "${session.title}" on ${session.date} and all ${count} member record${count === 1 ? "" : "s"}? This cannot be undone.`)) return;
          void onSave({ ...target, action: "delete-session", ids: session.records.map((record) => record.id) });
        }
        const date = new Date(session.date + "T00:00:00Z");
        return (
          <article key={key} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <button type="button" aria-expanded={open} onClick={() => setExpanded(open ? null : key)}
              className="block w-full p-3.5 text-left hover:bg-slate-50">
              <span className="flex items-center gap-2">
                <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
                  <span className="min-w-0 text-sm font-bold wrap-anywhere">{session.title}</span>
                  <time dateTime={session.date} className="shrink-0 whitespace-nowrap text-xs text-slate-600">
                    {date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}
                  </time>
                </span>
                <span className={`shrink-0 rounded-full px-2 py-1 text-[11px] font-bold ${state?.completed ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>
                  {state?.completed ? "Completed" : "Draft"}
                </span>
                <ChevronDown aria-hidden className={`size-4 shrink-0 text-slate-500 ${open ? "rotate-180" : ""}`} />
              </span>
            </button>
            <div className="mx-3.5 flex items-center justify-between gap-2 border-t border-slate-100 py-1">
              <div className="flex flex-wrap gap-x-3 gap-y-1 py-2 text-xs font-semibold">
                <span className="text-emerald-700">{good} good</span>
                <span className="text-rose-700">{bad} bad</span>
                <span className="text-blue-700">{percent}% good behavior</span>
              </div>
              {data.capabilities.delete_discipline && (
                <button type="button" disabled={busy} onClick={deleteSession}
                  aria-label={`Delete session ${session.title} on ${session.date}`}
                  className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-xl text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50">
                  Delete
                </button>
              )}
            </div>
            {open && (
              <div className="divide-y divide-slate-100 border-t border-slate-200 px-3.5">
                {[...session.records].sort((a, b) =>
                  a.user_name.trim().localeCompare(b.user_name.trim(), "en", { sensitivity: "base" })
                ).map((item) => (
                  <div key={item.id} className="py-3">
                    <div className="flex items-center justify-between gap-2">
                      <b className="min-w-0 flex-1 text-sm wrap-anywhere">{item.user_name}</b>
                      <span className="max-w-[48%] text-right text-xs font-semibold whitespace-pre-line text-slate-600 wrap-anywhere">
                        {item.status === "resolved" ? "Resolved" : item.type === "positive" ? "Good" : item.description?.trim() || "No reason recorded"}
                      </span>
                    </div>
                    {(item.status === "resolved" || item.type === "positive") && item.description && item.description !== "Good" && (
                      <p className="mt-1 text-xs text-slate-600 wrap-anywhere">{item.description}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </article>
        );
      })}
    </section>
  );
}

type AttendanceRecord = AttendanceSession["records"][number];

const attendanceLabels = {
  present: ["On time", "text-blue-700"],
  late: ["Late", "text-amber-700"],
  absent: ["Absent", "text-rose-700"],
  permit: ["Permit", "text-emerald-700"],
} as const;

function attendanceStatus(record: AttendanceRecord, permitted: boolean): keyof typeof attendanceLabels {
  if (record.status === "present") return record.on_time ? "present" : "late";
  if (record.status === "late") return "late";
  return permitted ? "permit" : "absent";
}

function AttendanceDetails({ session, permissions }: { session: AttendanceSession; permissions: PermissionRequestItem[] }) {
  const approved = useMemo(() => approvedMembers(permissions, session.date), [permissions, session.date]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<keyof typeof attendanceLabels | null>(null);
  const counts = { present: 0, late: 0, absent: 0, permit: 0 };
  const search = query.trim().toLowerCase();
  const matches = session.records.map((record) => {
    const permitted = record.status === "excused" || approved.has(record.user_id);
    const status = attendanceStatus(record, permitted);
    // Approved members can still attend. Count the permit without losing their attendance.
    if (permitted) counts.permit++;
    if (status !== "permit") counts[status]++;
    return { record, status, permitted };
  }).filter(({ record, status, permitted }) => {
    const included = filter === "permit" ? permitted : !filter || filter === status;
    return included && record.user_name.toLowerCase().includes(search);
  });
  return (
    <div className="space-y-2 border-t border-slate-200 bg-white p-2.5">
      <div className="grid grid-cols-4 gap-1" role="group" aria-label="Filter by attendance">
        {(Object.keys(counts) as Array<keyof typeof counts>).map((status) => (
          <button key={status} type="button" aria-pressed={filter === status}
            onClick={() => setFilter(filter === status ? null : status)}
            className={`rounded-lg bg-slate-50 text-[11px] font-medium ${filter === status ? "ring-2 ring-blue-500" : ""}`}>
            {attendanceLabels[status][0]}
            <b className={`block text-sm ${attendanceLabels[status][1]}`}>{counts[status]}</b>
          </button>
        ))}
      </div>
      <MobileSearch label="Search members" value={query} onChange={setQuery} />
      <ul className="max-h-[42dvh] divide-y divide-slate-100 overflow-y-auto px-1">
        {matches.map(({ record, status, permitted }) => {
          const [label, tone] = attendanceLabels[status];
          return (
            <li key={record.user_id} className="py-2">
              <div className="flex justify-between gap-2 text-xs font-semibold">
                <span className="wrap-anywhere">{record.user_name}</span>
                <span className={`shrink-0 ${tone}`}>{permitted && status !== "permit" && <span className="text-emerald-700">Permit &middot; </span>}{label}{label === "Late" && record.late_minutes > 0 ? ` (${record.late_minutes} min)` : ""}</span>
              </div>
              <p className="mt-1 text-[11px] text-slate-600">{record.communicated ? "Communicated" : "No communication"}</p>
              {record.notes && <p className="mt-1 text-xs wrap-anywhere">{record.notes}</p>}
            </li>
          );
        })}
        {!matches.length && <li className="py-3 text-center text-xs text-slate-500">No members found.</li>}
      </ul>
    </div>
  );
}

function AttendanceDashboard({ data, busy, draft, onResume, onStart, permissions }: {
  permissions: PermissionRequestItem[];
  data: MobileDisciplineData;
  busy: boolean;
  draft: AttendanceSession | null;
  onResume: (item: AttendanceSession) => void;
  onStart: () => void;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const canEdit = data.capabilities.mark_attendance || data.capabilities.complete_attendance;
  const drafts = data.attendance.filter((item) => !item.completed);
  const current = drafts.find((item) => item.date === draft?.date && item.session_type === draft.session_type);
  const active = current ? draft : drafts[0];
  const history = data.attendance.filter((item) => item !== (current ?? active));
  const presentCount = (session: AttendanceSession) => session.records.filter((record) => ["present", "late"].includes(record.status)).length;
  const present = active ? presentCount(active) : 0;
  const total = active?.records.length ?? 0;
  const activeKey = active && active.date + active.session_type;
  const toggle = (key: string) => setExpanded(expanded === key ? null : key);
  return (
    <>
      <section className="overflow-hidden rounded-2xl border border-[#bed7f7] bg-linear-to-br from-[#cbdfff] via-[#e1eeff] to-[#cbf3ee] text-blue-950 shadow-sm">
        <div className="p-3">
          {active && activeKey ? (
            <>
              <div className="flex items-center justify-between text-[11px] font-semibold">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/80 px-2 py-0.5 text-amber-800">
                  <span className="size-1.5 rounded-full bg-amber-500" />In progress
                </span>
                <time dateTime={active.date}>{new Date(active.date + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}</time>
              </div>
              <h2 className="mt-1.5 text-sm font-bold wrap-anywhere">{active.session_type}</h2>
              <div className="mt-1 flex items-center gap-2 text-xs font-semibold">
                <span>{present}/{total} present</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/80">
                  <div className="h-full rounded-full bg-teal-600" style={{ width: total ? `${100 * present / total}%` : "0%" }} />
                </div>
                <b className="text-teal-800">{total ? Math.round(100 * present / total) : 0}%</b>
              </div>
            </>
          ) : <h2 className="text-sm font-bold">No sessions in progress</h2>}
          {(active || canEdit) && (
            <div className="mt-2 flex gap-1.5 text-xs font-semibold">
              {active && canEdit && <button type="button" disabled={busy} onClick={() => onResume(active)}
                className="flex-1 rounded-xl bg-blue-700 px-2 text-white disabled:opacity-50">Resume</button>}
              {active && activeKey && <button type="button" aria-expanded={expanded === activeKey} onClick={() => toggle(activeKey)}
                className="flex-1 rounded-xl bg-white/85 px-1 text-blue-800">{expanded === activeKey ? "Hide details" : "View details"}</button>}
              {canEdit && <button type="button" disabled={busy} onClick={onStart}
                className={`inline-flex flex-1 items-center justify-center gap-1 rounded-xl px-1 disabled:opacity-50 ${active ? "bg-white/85 text-blue-800" : "bg-blue-700 text-white"}`}>
                <Plus className="size-3.5" />New<span className="max-[380px]:sr-only">session</span>
              </button>}
            </div>
          )}
        </div>
        {active && expanded === activeKey && <AttendanceDetails permissions={permissions} key={activeKey} session={active} />}
      </section>
      {!!history.length && (
        <section className="grid gap-2 text-blue-950">
          {history.map((item) => {
            const key = item.date + item.session_type;
            const open = expanded === key;
            const date = new Date(item.date + "T00:00:00Z");
            return (
              <article key={key} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
                <div className="flex items-center gap-1 px-2.5">
                  <button type="button" aria-expanded={open} onClick={() => toggle(key)}
                    className="flex min-w-0 flex-1 items-center gap-2 py-2 text-left">
                    <span className="flex w-9 shrink-0 flex-col items-center rounded-lg bg-blue-50 py-1 text-blue-700">
                      <span className="text-[10px] leading-3 font-semibold uppercase">{date.toLocaleDateString("en", { month: "short", timeZone: "UTC" })}</span>
                      <b className="text-sm leading-4">{date.getUTCDate()}</b>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-bold wrap-anywhere">{item.session_type}</span>
                      <span className="block text-[11px] text-slate-600">{date.getUTCFullYear()} &middot; {presentCount(item)}/{item.records.length} present</span>
                    </span>
                    {(item.completed || !canEdit) && <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${item.completed ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>{item.completed ? "Completed" : "Draft"}</span>}
                    <ChevronDown aria-hidden className={`size-4 shrink-0 text-slate-500 ${open ? "rotate-180" : ""}`} />
                  </button>
                  {!item.completed && canEdit && <button type="button" disabled={busy} onClick={() => onResume(item)}
                    className="px-1 text-xs font-bold text-blue-700">Resume</button>}
                </div>
                {open && <AttendanceDetails permissions={permissions} session={item} />}
              </article>
            );
          })}
        </section>
      )}
    </>
  );
}
