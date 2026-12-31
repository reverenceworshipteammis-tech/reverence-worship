import {
  CalendarDays, ChevronDown, ChevronRight, Clock3,
  HandCoins, LayoutDashboard, Receipt, Settings2, Users, Wallet,
} from "lucide-react";
import type { AdminFinanceData } from "./mobile-feature-views";

const sections = [
  { key: "overview", title: "Overview", icon: LayoutDashboard },
  { key: "payments", title: "Payments", icon: Wallet },
  { key: "expenses", title: "Expenses", icon: Receipt },
  { key: "contributions", title: "Contributions", icon: HandCoins },
  { key: "partners", title: "Partners", icon: Users },
  { key: "settings", title: "Settings", icon: Settings2 },
] as const;

export type FinanceSection = (typeof sections)[number]["key"];
type Navigate = (section: FinanceSection) => void;

export function FinanceNavigation({ section, onSelect }: {
  section: FinanceSection;
  onSelect: Navigate;
}) {
  return (
    <nav aria-label="Finance sections" className="grid grid-cols-3 gap-1 rounded-2xl border border-slate-200 bg-white p-1">
      {sections.map(({ key, title, icon: Icon }) => (
        <button
          key={key}
          type="button"
          onClick={() => onSelect(key)}
          aria-pressed={key === section}
          className="flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 aria-pressed:bg-blue-600 aria-pressed:text-white min-[420px]:flex-row min-[420px]:gap-1.5"
        >
          <Icon className="size-4" aria-hidden />
          {title}
        </button>
      ))}
    </nav>
  );
}

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
});

export function financeDate(date: string | null) {
  if (!date) return "Undated";
  const value = new Date(date);
  return Number.isNaN(value.getTime()) ? date : dateFormat.format(value);
}

export function financeLabel(value: string | null) {
  if (!value) return "Unspecified";
  return value.replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase());
}

const amount = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export function FinanceOverview({ data, onSelect }: { data: AdminFinanceData; onSelect: Navigate }) {
  const { summary, payments } = data;
  return (
    <div className="space-y-3 tabular-nums">
      <section className="rounded-3xl border border-[#bed7f7] bg-linear-to-br from-[#cbdfff] via-[#e1eeff] to-[#cbf3ee] p-4 text-blue-950 shadow-sm shadow-blue-900/10 min-[375px]:px-5">
        <details className="group">
          <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
            <span className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-sm font-bold">
                <Wallet className="size-4 text-teal-700" aria-hidden />
                Account balance
              </span>
              <span className="flex items-center gap-1.5 rounded-lg border border-white/90 bg-white/75 px-2 py-1 text-xs font-semibold">
                <CalendarDays className="size-3.5 text-blue-700" aria-hidden />{summary.year}
              </span>
            </span>
            <span className="mt-1 flex items-center gap-2 text-[28px] font-bold leading-tight tracking-tight">
              <span className="text-base font-semibold">RWF</span>
              {amount.format(summary.accountBalance)}
              <ChevronDown className="size-4 shrink-0 text-slate-600 group-open:rotate-180" aria-hidden />
            </span>
          </summary>
          <div className="mt-3 rounded-xl border border-white/75 bg-white/60 p-3 text-xs">
            <p className="mb-2 font-semibold">{summary.period}</p>
            <dl className="space-y-1.5">
              {([
                ["Opening balance", summary.openingBalance],
                ["Member payments", summary.received],
                ["Event payments", summary.eventIncome],
                ["Gifts", summary.giftIncome],
                ["Sponsor payments", summary.sponsorIncome],
                ["Approved expenses", -summary.approved],
                ["Reserved for pending expenses", -summary.pending],
              ] as const).map(([label, value]) => (
                <div key={label} className="flex justify-between gap-2">
                  <dt className="text-slate-600">{label}</dt>
                  <dd className="text-right font-semibold">{amount.format(value || 0)}</dd>
                </div>
              ))}
            </dl>
          </div>
        </details>
        <dl className="mt-4 grid grid-cols-2 divide-x divide-blue-900/15 border-t border-blue-900/15 pt-3">
          <div className="pr-2">
            <dt className="flex items-center gap-1.5 text-[11px] text-slate-600">
              <Receipt className="size-3.5 shrink-0" aria-hidden />Approved expenses
            </dt>
            <dd className="mt-1 text-sm font-bold">RWF {amount.format(summary.approved)}</dd>
          </div>
          <div className="pl-3">
            <dt className="flex items-center gap-1.5 text-[11px] text-slate-600">
              <Clock3 className="size-3.5 shrink-0 text-amber-700" aria-hidden />Pending expenses
            </dt>
            <dd className="mt-1 text-sm font-bold">RWF {amount.format(summary.pending)}</dd>
          </div>
        </dl>
      </section>

      <dl className="grid grid-cols-3 divide-x divide-slate-100 rounded-2xl border border-slate-200 bg-white py-3 text-center">
        {[
          ["Payments", summary.paymentCount],
          ["Active events", summary.activeEvents],
          ["Members", data.contributions.length],
        ].map(([label, value]) => (
          <div key={label} className="flex flex-col-reverse gap-0.5">
            <dt className="text-[11px] font-medium text-slate-600">{label}</dt>
            <dd className="text-lg font-bold leading-6 text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>

      <section className="rounded-2xl border border-slate-200 bg-white px-3.5 pb-1">
        <div className="flex items-center justify-between gap-2 py-1">
          <h2 className="text-[15px] font-bold text-slate-900">Recent payments</h2>
          <button type="button" onClick={() => onSelect("payments")} className="flex items-center gap-1 text-xs font-bold text-blue-700">
            {summary.paymentCount > payments.length ? "View list" : "View all"}
            <ChevronRight className="size-4" aria-hidden />
          </button>
        </div>
        {!payments.length && <p className="border-t border-slate-100 py-6 text-center text-sm text-slate-500">No completed payments for {summary.year}.</p>}
        {payments.slice(0, 8).map((payment) => (
          <details key={payment.id} className="group border-t border-slate-100">
            <summary className="flex cursor-pointer list-none items-center gap-2 py-3 [&::-webkit-details-marker]:hidden">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-blue-50 text-[11px] font-bold uppercase text-blue-700 max-[359px]:hidden">
                {payment.member.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join("")}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-semibold leading-[17px] text-slate-900">{payment.member}</span>
                <span className="mt-1 block text-[11px] text-slate-500">{financeDate(payment.date)} &middot; {financeLabel(payment.method)}</span>
              </span>
              <span className="max-w-[40%] text-right text-xs font-bold text-emerald-700">
                {amount.format(payment.amount)} <span className="text-[10px] font-medium">RWF</span>
              </span>
              <ChevronDown aria-hidden className="size-3.5 shrink-0 text-slate-400 group-open:rotate-180" />
            </summary>
            <dl className="mb-3 grid gap-2 rounded-xl bg-slate-50 p-3 text-xs">
              {[
                ["Payment ID", String(payment.id)],
                ["Term", payment.term ? String(payment.term) : "Unassigned"],
                ["Recorded by", payment.recorded_by],
                ["Notes", payment.notes],
              ].map(([label, value]) => value && (
                <div key={label} className="flex justify-between gap-3">
                  <dt className="shrink-0 text-slate-500">{label}</dt>
                  <dd className="text-right font-medium text-slate-800">{value}</dd>
                </div>
              ))}
            </dl>
          </details>
        ))}
      </section>
    </div>
  );
}
