"use client";

import { useState } from "react";
import { LoaderCircle } from "lucide-react";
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
  busy: boolean;
  onFilterRange: (from: string, to: string) => Promise<void>;
};

const cards: Array<{ type: MobilePerformanceType; title: string; label: string }> = [
  { type: "attendance", title: "Attendance", label: "Attended" },
  { type: "communication", title: "Communication", label: "Communicated" },
  { type: "discipline", title: "Discipline", label: "Good behavior" },
  { type: "contribution", title: "Contribution", label: "Paid" },
];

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

export function MobilePerformanceView({
  data,
  activeType,
  onSelectType,
  busy,
  onFilterRange,
}: Props) {
  const [fromDraft, setFromDraft] = useState<string | null>(null);
  const [toDraft, setToDraft] = useState<string | null>(null);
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

  const totalRecords =
    activeType === "discipline"
      ? data.records.discipline.length
      : activeType === "contribution"
        ? data.records.contribution.length
        : data.records.attendance.length;

  const pageSize = 5;
  const totalPages = Math.max(1, Math.ceil(totalRecords / pageSize));
  const currentPage = Math.min(page, totalPages);
  const offset = (currentPage - 1) * pageSize;

  function selectType(next: MobilePerformanceType) {
    onSelectType(next);
    setPage(1);
  }

  async function applyFilter(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    await onFilterRange(from, to);
  }

  function cardSubtitle(type: MobilePerformanceType) {
    if (!data) return "";
    if (type === "attendance") return `${data.metrics.attendance.present} / ${data.metrics.attendance.total} sessions`;
    if (type === "communication") return `${data.metrics.communication.communicated} / ${data.metrics.communication.total} sessions`;
    if (type === "discipline") return `${data.metrics.discipline.good} / ${data.metrics.discipline.total} records`;
    return `${rwf(data.metrics.contribution.paid)} / ${rwf(data.metrics.contribution.expected)}`;
  }

  return (
    <div className="space-y-4">
      <form onSubmit={applyFilter} className="grid grid-cols-1 min-[390px]:grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-white p-3">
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

      <div className="grid grid-cols-2 gap-2.5">
        {cards.map((card) => {
          const rate = data.metrics[card.type].rate;
          const visualRate = Math.max(0, Math.min(100, rate));
          const active = activeType === card.type;
          return (
            <button
              key={card.type}
              type="button"
              onClick={() => selectType(card.type)}
              className={`rounded-2xl border bg-white p-3 text-left shadow-sm transition ${
                active ? "border-blue-500 ring-2 ring-blue-100" : "border-slate-200"
              }`}
            >
              <div className="flex flex-col items-start gap-2 min-[430px]:flex-row min-[430px]:items-center">
                <div
                  className="size-11 shrink-0 rounded-full p-[4px]"
                  style={{ background: `conic-gradient(${toneColor(rate)} ${visualRate}%, #e5e7eb 0)` }}
                >
                  <div className="flex size-full items-center justify-center rounded-full bg-white text-[11px] font-extrabold text-slate-900">
                    {rate}%
                  </div>
                </div>
                <div className="min-w-0">
                  <b className="block text-xs text-slate-900">{card.title}</b>
                  <span className="block text-[11px] text-slate-600">{cardSubtitle(card.type)}</span>
                </div>
              </div>
            </button>
          );
        })}
      </div>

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

      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              {activeType === "contribution" ? "Payment history" : `${cards.find((c) => c.type === activeType)?.title} records`}
            </h2>
            <p className="text-[11px] text-slate-500">
              {data.range_label} · {totalRecords} {totalRecords === 1 ? "record" : "records"}
            </p>
          </div>
        </div>

        {activeType === "attendance" ? (
          <div className="grid gap-2">
            {data.records.attendance.slice(offset, offset + pageSize).map((record) => (
              <article key={record.id} className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <b className="text-sm text-slate-900">{record.session}</b>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold capitalize ${
                      record.status === "present"
                        ? "bg-emerald-100 text-emerald-700"
                        : record.status === "excused"
                          ? "bg-blue-100 text-blue-700"
                          : "bg-rose-100 text-rose-700"
                    }`}
                  >
                    {record.status}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {record.date} · {record.onTime ? "On time" : record.lateMinutes > 0 ? `${record.lateMinutes}m late` : "Not on time"}
                </p>
                {record.notes ? <p className="mt-2 text-xs text-slate-700">{record.notes}</p> : null}
              </article>
            ))}
          </div>
        ) : null}

        {activeType === "communication" ? (
          <div className="grid gap-2">
            {data.records.attendance.slice(offset, offset + pageSize).map((record) => (
              <article key={record.id} className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <b className="text-sm text-slate-900">{record.session}</b>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      record.communicated
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {record.communicated ? "Communicated" : "Not communicated"}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {record.date} · Attendance: <span className="capitalize">{record.status}</span>
                </p>
                {record.notes ? <p className="mt-2 text-xs text-slate-700">{record.notes}</p> : null}
              </article>
            ))}
          </div>
        ) : null}

        {activeType === "discipline" ? (
          <div className="grid gap-2">
            {data.records.discipline.slice(offset, offset + pageSize).map((record) => (
              <article key={record.id} className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <b className="text-sm text-slate-900">{record.title}</b>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold capitalize ${
                      record.type === "positive" ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"
                    }`}
                  >
                    {record.type} ({record.points} pts)
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {record.date} · Status: <span className="capitalize">{record.status}</span>
                </p>
                {record.description ? <p className="mt-2 text-xs text-slate-700">{record.description}</p> : null}
              </article>
            ))}
          </div>
        ) : null}

        {activeType === "contribution" ? (
          <div className="grid gap-2">
            {data.records.contribution.slice(offset, offset + pageSize).map((payment) => (
              <article key={payment.id} className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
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
          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              disabled={currentPage === 1}
              onClick={() => setPage(currentPage - 1)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-40"
            >
              Previous
            </button>
            <span className="text-xs font-medium text-slate-500">
              Page {currentPage} of {totalPages}
            </span>
            <button
              type="button"
              disabled={currentPage === totalPages}
              onClick={() => setPage(currentPage + 1)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        ) : null}
      </section>
    </div>
  );
}
