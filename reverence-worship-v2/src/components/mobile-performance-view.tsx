"use client";

import { useState } from "react";
import {
  CalendarDays, CalendarCheck, CalendarX, ChevronDown, ChevronLeft, ChevronRight,
  Clock3, LoaderCircle, MessageCircle, MessageCircleCheck, MessageCircleOff,
  ShieldAlert, ShieldCheck, Wallet,
} from "lucide-react";
import type { PerformanceMetrics } from "@/lib/user-performance";

export type MobilePerformanceType = "attendance" | "communication" | "discipline" | "contribution";

export type MobilePerformanceData = {
  year: number;
  year_bounded: boolean;
  from: string;
  to: string;
  range_label: string;
  metrics: PerformanceMetrics;
  records: {
    discipline: Array<{
      id: number;
      date: string;
      title: string;
      description: string | null;
      type: string;
      points: number;
      status: string;
    }>;
    attendance: Array<{
      id: number;
      date: string;
      session: string;
      status: string;
      onTime: boolean;
      lateMinutes: number;
      communicated: boolean;
      notes: string | null;
    }>;
    contribution: Array<{
      id: number;
      date: string;
      amount: number;
      term: number | null;
      method: string | null;
      status: string;
      reference: string | null;
    }>;
  };
};

type Props = {
  data: MobilePerformanceData | null;
  activeType: MobilePerformanceType;
  onSelectType: (type: MobilePerformanceType) => void;
  contributionView: React.ReactElement | null;
  busy: boolean;
  onFilterRange: (from: string, to: string) => Promise<boolean>;
};

const cards = [
  { type: "attendance", title: "Attendance", icon: CalendarCheck },
  { type: "communication", title: "Communication", icon: MessageCircle },
  { type: "discipline", title: "Discipline", icon: ShieldCheck },
  { type: "contribution", title: "Contribution", icon: Wallet },
] as const;

function toneColor(rate: number) {
  if (rate >= 100) return "#10b981";
  if (rate >= 75) return "#3b82f6";
  if (rate >= 50) return "#f59e0b";
  if (rate > 0) return "#ef4444";
  return "#94a3b8";
}

function rwf(value: number) {
  return `RWF ${Math.round(value).toLocaleString()}`;
}

const recordTones = {
  good: "bg-emerald-50 text-emerald-700",
  warning: "bg-amber-50 text-amber-800",
  missed: "bg-rose-50 text-rose-700",
  neutral: "bg-blue-50 text-blue-700",
};

type DetailRow = {
  id: number;
  title: string;
  date: string;
  status: string;
  detail: string;
  note: string | null;
  resolution?: string;
  icon: typeof CalendarDays;
  tone: keyof typeof recordTones;
};

function detailRows(type: MobilePerformanceType, records: MobilePerformanceData["records"]): DetailRow[] {
  if (type === "contribution") return [];
  if (type === "discipline") {
    return records.discipline.map((record) => ({
      id: record.id,
      title: record.title,
      date: record.date,
      status: record.type,
      detail: `${record.points} ${Math.abs(record.points) === 1 ? "pt" : "pts"}`,
      note: record.description,
      icon: record.type === "positive" ? ShieldCheck : ShieldAlert,
      tone: record.type === "positive" ? "good" : "missed",
      resolution: record.status,
    }));
  }

  return records.attendance.map((record) => {
    const session = { id: record.id, title: record.session, date: record.date, note: record.notes };
    if (type === "communication") {
      return {
        ...session,
        status: record.communicated ? "Communicated" : "Not communicated",
        detail: record.status,
        icon: record.communicated ? MessageCircleCheck : MessageCircleOff,
        tone: record.communicated ? "good" : "warning",
      };
    }

    const attended = record.status === "present" || record.status === "late";
    const late = attended && (!record.onTime || record.status === "late");
    const absent = record.status === "absent";
    return {
      ...session,
      status: record.status,
      detail: !attended ? "" : !late ? "On time" : record.lateMinutes > 0 ? `${record.lateMinutes} min late` : "Late",
      icon: late ? Clock3 : absent ? CalendarX : attended ? CalendarCheck : CalendarDays,
      tone: late ? "warning" : absent ? "missed" : attended ? "good" : "neutral",
    };
  });
}

function RecordRow({ row }: { row: DetailRow }) {
  const Icon = row.icon;
  return (
    <li className="py-3">
      <div className="flex items-center gap-2.5">
        <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${recordTones[row.tone]}`}>
          <Icon className="size-[18px]" aria-hidden />
        </span>
        <div className="flex-1">
          <h3 className="text-[13px] font-bold leading-[18px] text-slate-900">{row.title}</h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {row.date}
            {row.resolution && <span className="capitalize"> &middot; {row.resolution}</span>}
          </p>
        </div>
        <div className="flex max-w-[40%] flex-col items-end gap-1 text-right">
          <span className={`rounded-lg px-2 py-1 text-[10px] font-bold leading-3 first-letter:uppercase ${recordTones[row.tone]}`}>
            {row.status}
          </span>
          {row.detail && <span className="text-[11px] font-medium text-slate-600 first-letter:uppercase">{row.detail}</span>}
        </div>
      </div>
      {row.note && (
        <p className="mt-2 ml-11 rounded-lg bg-slate-50 px-2.5 py-2 text-xs leading-5 whitespace-pre-wrap text-slate-600">
          {row.note}
        </p>
      )}
    </li>
  );
}

export function MobilePerformanceView({
  data,
  activeType,
  onSelectType,
  contributionView,
  busy,
  onFilterRange,
}: Props) {
  const [editingPeriod, setEditingPeriod] = useState(false);
  const [fromDraft, setFromDraft] = useState<string | null>(null);
  const [toDraft, setToDraft] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  if (!data) {
    return (
      <div className="grid place-items-center py-12 text-slate-500">
        <LoaderCircle className="size-6 animate-spin text-blue-600" />
        <p className="mt-2 text-xs">Loading your performance details…</p>
      </div>
    );
  }

  const from = fromDraft ?? data.from;
  const to = toDraft ?? data.to;
  const dateBounds = data.year_bounded ? { min: `${data.year}-01-01`, max: `${data.year}-12-31` } : {};
  const contributionBalance = Math.max(0, data.metrics.contribution.expected - data.metrics.contribution.paid);

  const rows = detailRows(activeType, data.records);
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(row.status, (counts.get(row.status) ?? 0) + 1);
  const filtered = status === null ? rows : rows.filter((row) => row.status === status);
  const totalRecords = activeType === "contribution" ? data.records.contribution.length : filtered.length;

  const pageSize = 5;
  const totalPages = Math.max(1, Math.ceil(totalRecords / pageSize));
  const currentPage = Math.min(page, totalPages);
  const offset = (currentPage - 1) * pageSize;

  function selectType(next: MobilePerformanceType) {
    onSelectType(next);
    setStatus(null);
    setPage(1);
  }

  async function applyFilter(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (await onFilterRange(from, to)) {
      setPage(1);
      setStatus(null);
      setEditingPeriod(false);
      setFromDraft(null);
      setToDraft(null);
    }
  }

  function cardSubtitle(type: MobilePerformanceType) {
    if (!data) return "";
    if (type === "attendance") return `${data.metrics.attendance.present} / ${data.metrics.attendance.total} sessions`;
    if (type === "communication") return `${data.metrics.communication.communicated} / ${data.metrics.communication.total} sessions`;
    if (type === "discipline") return `${data.metrics.discipline.good} / ${data.metrics.discipline.total} records`;
    return `${rwf(data.metrics.contribution.paid)} paid`;
  }

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <button
          type="button"
          aria-expanded={editingPeriod}
          aria-label={`Change period, ${data.range_label}`}
          onClick={() => setEditingPeriod(!editingPeriod)}
          className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-[13px] font-semibold text-slate-800"
        >
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-600">
            <CalendarDays className="size-[18px]" />
          </span>
          {data.range_label}
          <ChevronDown className={`ml-auto size-4 shrink-0 text-slate-500 transition-transform ${editingPeriod ? "rotate-180" : ""}`} />
        </button>
        {editingPeriod && (
          <form onSubmit={applyFilter} className="grid grid-cols-1 gap-2 border-t border-slate-100 p-3 min-[410px]:grid-cols-2">
            <label className="grid gap-1 text-[11px] font-semibold text-slate-600">
              From
              <input
                type="date"
                {...dateBounds}
                value={from}
                onChange={(event) => setFromDraft(event.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800"
              />
            </label>
            <label className="grid gap-1 text-[11px] font-semibold text-slate-600">
              To
              <input
                type="date"
                {...dateBounds}
                value={to}
                onChange={(event) => setToDraft(event.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800"
              />
            </label>
            <button
              type="submit"
              disabled={busy}
              className="col-span-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 py-2 text-xs font-bold text-white disabled:opacity-60"
            >
              {busy ? <LoaderCircle className="size-3.5 animate-spin" /> : null}
              Apply period
            </button>
          </form>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        {cards.map(({ type, title, icon: Icon }) => {
          const rate = data.metrics[type].rate;
          const active = activeType === type;
          return (
            <button
              key={type}
              type="button"
              aria-pressed={active}
              onClick={() => selectType(type)}
              className={`rounded-xl border px-2.5 py-2 text-left transition-colors ${
                active
                  ? "border-blue-600 bg-linear-to-br from-blue-500 to-blue-700 text-white shadow-md shadow-blue-600/15"
                  : "border-slate-200 bg-white text-slate-900 hover:border-blue-300"
              }`}
            >
              <span className="flex items-center gap-1.5 text-xs font-semibold">
                <Icon className={`size-3.5 shrink-0 max-[359px]:hidden ${active ? "text-white" : "text-slate-500"}`} />
                {title}
              </span>
              <span className="mt-0.5 flex items-center gap-2">
                <span className="shrink-0 text-xl font-bold leading-6 tracking-tight tabular-nums">
                  {rate}<span className="ml-0.5 text-sm">%</span>
                </span>
                <span className={`h-1.5 flex-1 overflow-hidden rounded-full ${active ? "bg-white/25" : "bg-slate-100"}`}>
                  <span
                    className="block h-full rounded-full"
                    style={{
                      width: `${Math.max(0, Math.min(100, rate))}%`,
                      backgroundColor: active ? "white" : toneColor(rate),
                    }}
                  />
                </span>
              </span>
              <span className={`block text-[11px] font-medium leading-4 ${active ? "text-blue-50" : "text-slate-500"}`}>
                {cardSubtitle(type)}
              </span>
            </button>
          );
        })}
      </div>

      {activeType === "contribution" && contributionView ? contributionView : (
        <>
          {activeType === "contribution" ? (
            <div className="grid gap-2 min-[400px]:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                <p className="text-[10px] text-slate-500">Expected</p>
                <p className="mt-0.5 text-xs font-bold text-slate-900">{rwf(data.metrics.contribution.expected)}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                <p className="text-[10px] text-slate-500">Paid</p>
                <p className="mt-0.5 text-xs font-bold text-emerald-700">{rwf(data.metrics.contribution.paid)}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                <p className="text-[10px] text-slate-500">Remaining</p>
                <p className="mt-0.5 text-xs font-bold text-amber-700">{rwf(contributionBalance)}</p>
              </div>
            </div>
          ) : null}

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <h2 className="px-4 pt-4 pb-3 text-base font-bold tracking-tight text-slate-900">
              {activeType === "contribution" ? "Payment history" : `${cards.find((c) => c.type === activeType)?.title} records`}
            </h2>

            {rows.length > 0 && (
              <>
                <div role="group" aria-label="Filter records by status" className="mx-3 flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
                  {[null, ...counts.keys()].map((value) => (
                    <button
                      key={value ?? "all"}
                      type="button"
                      aria-pressed={status === value}
                      onClick={() => {
                        setStatus(value);
                        setPage(1);
                      }}
                      className="flex min-w-11 flex-auto flex-col items-center justify-center rounded-lg px-1 py-1.5 text-slate-600 aria-pressed:bg-white aria-pressed:text-blue-700 aria-pressed:shadow-sm"
                    >
                      <span className="text-base font-bold leading-5 tabular-nums">
                        {value === null ? rows.length : counts.get(value)}
                      </span>
                      <span className="text-[10px] font-semibold leading-4 first-letter:uppercase min-[360px]:text-[11px]">
                        {value ?? "All"}
                      </span>
                    </button>
                  ))}
                </div>
                <ul className="divide-y divide-slate-100 px-3.5">
                  {filtered.slice(offset, offset + pageSize).map((row) => (
                    <RecordRow key={row.id} row={row} />
                  ))}
                </ul>
              </>
            )}

            {activeType === "contribution" ? (
              <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white px-3.5 empty:hidden">
                {data.records.contribution.slice(offset, offset + pageSize).map((payment) => (
                  <article key={payment.id} className="py-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <b className="text-sm text-emerald-700">{rwf(payment.amount)}</b>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold capitalize text-slate-700">
                        {payment.status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {payment.date}
                      {payment.term ? ` · Term ${payment.term}` : ""}
                      {payment.method ? ` · ${payment.method}` : ""}
                    </p>
                    {payment.reference ? (
                      <p className="mt-1 text-[11px] text-slate-500">Ref: {payment.reference}</p>
                    ) : null}
                  </article>
                ))}
              </div>
            ) : null}

            {totalRecords === 0 ? (
              <p className="rounded-2xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-500">
                No records found for {data.range_label}.
              </p>
            ) : null}

            {totalRecords > pageSize ? (
              <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/60 px-3 py-1.5">
                <button
                  type="button"
                  disabled={currentPage === 1}
                  onClick={() => setPage(currentPage - 1)}
                  className="flex items-center gap-1 text-xs font-semibold text-blue-700 disabled:text-slate-400"
                >
                  <ChevronLeft className="size-4" /> Previous
                </button>
                <span aria-live="polite" className="text-xs font-medium text-slate-500">
                  Page {currentPage} of {totalPages}
                </span>
                <button
                  type="button"
                  disabled={currentPage === totalPages}
                  onClick={() => setPage(currentPage + 1)}
                  className="flex items-center gap-1 text-xs font-semibold text-blue-700 disabled:text-slate-400"
                >
                  Next <ChevronRight className="size-4" />
                </button>
              </div>
            ) : null}
          </section>
        </>
      )}
    </div>
  );
}
