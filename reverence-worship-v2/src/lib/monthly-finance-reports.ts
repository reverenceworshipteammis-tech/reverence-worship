import "server-only";

import JSZip from "jszip";
import { getEmailConfiguration } from "@/lib/email-config";
import { kigaliDateKey } from "@/lib/calendar-date";
import { parseFinanceReportRecipients, previousMonthFinanceReportPeriod, type FinanceReportPeriod } from "@/lib/monthly-finance-report-rules";
import { sendEmailWithAttachments } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { settingToBoolean } from "@/lib/system-settings";

function dateAtUtc(date: string) {
  return new Date(`${date}T00:00:00.000Z`);
}

function nextMonthStart(period: FinanceReportPeriod) {
  return new Date(Date.UTC(period.year, period.month, 1));
}

function amount(value: unknown) {
  const numeric = Number(value ?? 0);
  return Number.isFinite(numeric) ? numeric : 0;
}

function dateKey(date: Date | null) {
  return date?.toISOString().slice(0, 10) ?? "";
}

function csvCell(value: unknown) {
  const text = String(value ?? "");
  return `"${text.replaceAll('"', '""')}"`;
}

function csv(rows: unknown[][]) {
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
}

function fundTypeLabel(value: string | null) {
  if (value === "one_time" || value === "annual") return "One Time";
  if (value === "monthly") return "Monthly";
  if (value === "termly") return "Termly";
  return value ?? "One Time";
}

function monthLabel(period: FinanceReportPeriod) {
  return new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(period.year, period.month - 1, 1)));
}

async function buildMonthlyFinanceArchive(period: FinanceReportPeriod) {
  const startDate = dateAtUtc(period.from);
  const endDate = nextMonthStart(period);
  const yearStart = new Date(Date.UTC(period.year, 0, 1));
  const [termSetting, commitments, memberPayments, eventPayments, gifts, partners, expenses, actionPlans] = await Promise.all([
    prisma.financeTermSetting.findFirst({ where: { currentYear: period.year }, orderBy: { id: "desc" } }),
    prisma.contribution.findMany({
      where: { year: period.year },
      include: { user: { select: { name: true, email: true } } },
      orderBy: { user: { name: "asc" } },
    }),
    prisma.payment.findMany({
      where: { paymentDate: { gte: yearStart, lt: endDate }, status: { not: "voided" } },
      include: { user: { select: { name: true, email: true } } },
      orderBy: [{ paymentDate: "asc" }, { id: "asc" }],
    }),
    prisma.eventContributionPayment.findMany({
      where: { paymentDate: { gte: yearStart, lt: endDate }, status: { not: "voided" } },
      include: { event: { select: { title: true } }, user: { select: { name: true, email: true } } },
      orderBy: [{ paymentDate: "asc" }, { id: "asc" }],
    }),
    prisma.gift.findMany({
      where: { date: { gte: yearStart, lt: endDate } },
      orderBy: [{ date: "asc" }, { id: "asc" }],
    }),
    prisma.sponsor.findMany({
      include: { payments: { where: { paymentDate: { gte: yearStart, lt: endDate } }, orderBy: [{ paymentDate: "asc" }, { id: "asc" }] } },
      orderBy: { name: "asc" },
    }),
    prisma.expense.findMany({
      where: { date: { gte: yearStart, lt: endDate } },
      orderBy: [{ date: "asc" }, { id: "asc" }],
    }),
    prisma.actionPlan.findMany({
      where: { department: "finance", year: period.year },
      include: { tasks: { include: { assignee: { select: { name: true } } }, orderBy: [{ deadline: "asc" }, { id: "asc" }] } },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  const inPeriod = (date: Date) => date >= startDate && date < endDate;
  const currentMemberPayments = memberPayments.filter((payment) => inPeriod(payment.paymentDate));
  const currentEventPayments = eventPayments.filter((payment) => inPeriod(payment.paymentDate));
  const currentGifts = gifts.filter((gift) => gift.date && inPeriod(gift.date));
  const currentSponsorPayments = partners.flatMap((partner) => partner.payments
    .filter((payment) => inPeriod(payment.paymentDate))
    .map((payment) => ({ partnerName: partner.name, payment })));
  const currentExpenses = expenses.filter((expense) => expense.date && inPeriod(expense.date));
  const recognizedExpenses = currentExpenses.filter((expense) => ["approved", "void_pending"].includes(expense.status ?? ""));

  const memberIncome = currentMemberPayments.reduce((sum, payment) => sum + amount(payment.amount), 0);
  const eventIncome = currentEventPayments.reduce((sum, payment) => sum + amount(payment.amount), 0);
  const giftIncome = currentGifts.reduce((sum, gift) => sum + amount(gift.receivedAmount), 0);
  const partnerIncome = currentSponsorPayments.reduce((sum, entry) => sum + amount(entry.payment.amount), 0);
  const expenseTotal = recognizedExpenses.reduce((sum, expense) => sum + amount(expense.amount), 0);
  const monthIncome = memberIncome + eventIncome + giftIncome + partnerIncome;
  const partnerCommitments = partners.filter((partner) => partner.year === period.year);
  const memberCommitmentTotal = commitments.reduce((sum, item) => sum + amount(item.annualAmount), 0);
  const partnerCommitmentTotal = partnerCommitments.reduce((sum, item) => sum + amount(item.commitmentAmount), 0);
  const openingBalance = amount(termSetting?.openingBalance)
    + memberPayments.filter((payment) => payment.paymentDate < startDate).reduce((sum, payment) => sum + amount(payment.amount), 0)
    + eventPayments.filter((payment) => payment.paymentDate < startDate).reduce((sum, payment) => sum + amount(payment.amount), 0)
    + gifts.filter((gift) => gift.date && gift.date < startDate).reduce((sum, gift) => sum + amount(gift.receivedAmount), 0)
    + partners.flatMap((partner) => partner.payments).filter((payment) => payment.paymentDate < startDate).reduce((sum, payment) => sum + amount(payment.amount), 0)
    - expenses.filter((expense) => expense.date && expense.date < startDate && ["approved", "void_pending"].includes(expense.status ?? ""))
      .reduce((sum, expense) => sum + amount(expense.amount), 0);

  const ledgerRows: Array<{ date: string; description: string; type: string; income: number; expense: number; status: string }> = [
    ...currentMemberPayments.map((payment) => ({ date: dateKey(payment.paymentDate), description: payment.user?.name ?? "Unknown member", type: "Member contribution", income: amount(payment.amount), expense: 0, status: payment.status ?? "completed" })),
    ...currentEventPayments.map((payment) => ({ date: dateKey(payment.paymentDate), description: `${payment.event.title} - ${payment.user?.name ?? "Guest"}`, type: "Event contribution", income: amount(payment.amount), expense: 0, status: payment.status })),
    ...currentGifts.map((gift) => ({ date: dateKey(gift.date), description: `Gift - ${gift.donorName}`, type: "Gift", income: amount(gift.receivedAmount), expense: 0, status: gift.status ?? "pending" })),
    ...currentSponsorPayments.map(({ partnerName, payment }) => ({ date: dateKey(payment.paymentDate), description: `Financial partner - ${partnerName}`, type: "Financial partner payment", income: amount(payment.amount), expense: 0, status: "completed" })),
    ...recognizedExpenses.map((expense) => ({ date: dateKey(expense.date), description: expense.description ?? "Expense", type: "Expense", income: 0, expense: amount(expense.amount), status: expense.status ?? "approved" })),
  ].sort((left, right) => left.date.localeCompare(right.date) || left.description.localeCompare(right.description));
  let balance = openingBalance;
  const ledger = ledgerRows.map((row) => {
    balance += row.income - row.expense;
    return [...Object.values(row), balance];
  });

  const zip = new JSZip();
  zip.file("00-finance-summary.csv", csv([
    ["Report month", "Member commitments for year (RWF)", "Financial partner commitments for year (RWF)", "Opening balance", "Member contributions", "Event contributions", "Gifts received", "Financial partner payments", "Total income", "Approved expenses", "Closing balance"],
    [monthLabel(period), memberCommitmentTotal, partnerCommitmentTotal, openingBalance, memberIncome, eventIncome, giftIncome, partnerIncome, monthIncome, expenseTotal, openingBalance + monthIncome - expenseTotal],
  ]));
  zip.file("01-member-commitments.csv", csv([
    ["Year", "Member", "Email", "Annual commitment (RWF)", "Status", "Notes"],
    ...commitments.map((item) => [item.year, item.user.name, item.user.email, amount(item.annualAmount), item.status ?? "active", item.notes ?? ""]),
  ]));
  zip.file("02-member-payments.csv", csv([
    ["Date", "Member", "Email", "Term", "Amount (RWF)", "Method", "Reference", "Status", "Notes"],
    ...currentMemberPayments.map((item) => [dateKey(item.paymentDate), item.user?.name ?? "Unknown", item.user?.email ?? "", item.term ?? "", amount(item.amount), item.paymentMethod ?? "", item.referenceNumber ?? "", item.status ?? "completed", item.notes ?? ""]),
  ]));
  zip.file("03-event-contributions.csv", csv([
    ["Date", "Event", "Contributor", "Email", "Amount (RWF)", "Method", "Reference", "Status", "Notes"],
    ...currentEventPayments.map((item) => [dateKey(item.paymentDate), item.event.title, item.user?.name ?? "Guest", item.user?.email ?? "", amount(item.amount), item.paymentMethod, item.referenceNumber ?? "", item.status, item.notes ?? ""]),
  ]));
  zip.file("04-gifts.csv", csv([
    ["Date", "Donor", "Gift type", "Committed (RWF)", "Received (RWF)", "Status", "Notes"],
    ...currentGifts.map((item) => [dateKey(item.date), item.donorName, item.giftType ?? "", amount(item.commitmentAmount), amount(item.receivedAmount), item.status ?? "pending", item.notes ?? ""]),
  ]));
  zip.file("05-financial-partners.csv", csv([
    ["Partner", "Year", "Fund type", "Commitment (RWF)", "Received this month (RWF)", "Status", "Notes"],
    ...partners.filter((partner) => partner.year === period.year || partner.payments.some((payment) => inPeriod(payment.paymentDate))).map((partner) => [
      partner.name,
      partner.year,
      fundTypeLabel(partner.fundType),
      amount(partner.commitmentAmount),
      partner.payments.filter((payment) => inPeriod(payment.paymentDate)).reduce((sum, payment) => sum + amount(payment.amount), 0),
      partner.status ?? "active",
      partner.notes ?? "",
    ]),
  ]));
  zip.file("06-expenses.csv", csv([
    ["Date", "Category", "Description", "Amount (RWF)", "Status", "Reference", "Notes"],
    ...currentExpenses.map((item) => [dateKey(item.date), item.category ?? "", item.description ?? "", amount(item.amount), item.status ?? "pending", item.referenceNumber ?? "", item.notes ?? ""]),
  ]));
  zip.file("07-ledger.csv", csv([
    ["Date", "Description", "Type", "Income (RWF)", "Expense (RWF)", "Status", "Running balance (RWF)"],
    ...ledger,
  ]));
  zip.file("08-finance-action-plans.csv", csv([
    ["Plan", "Description", "Start date", "Due date", "Status", "Priority", "Progress", "Task", "Assignee", "Budget (RWF)", "Task status", "Deadline"],
    ...actionPlans.flatMap((plan) => plan.tasks.length
      ? plan.tasks.map((task) => [plan.title, plan.description ?? "", dateKey(plan.startDate), dateKey(plan.dueDate), plan.status, plan.priority, `${plan.progress}%`, task.taskName, task.assignee?.name ?? "", amount(task.estimatedBudget), task.status, dateKey(task.deadline)])
      : [[plan.title, plan.description ?? "", dateKey(plan.startDate), dateKey(plan.dueDate), plan.status, plan.priority, `${plan.progress}%`, "", "", 0, "", ""]]),
  ]));

  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 6 } });
}

async function claimDelivery(period: FinanceReportPeriod, recipient: string) {
  const existing = await prisma.financeReportDelivery.findUnique({ where: { period: period.key } });
  const now = new Date();
  if (!existing) {
    try {
      await prisma.financeReportDelivery.create({ data: { period: period.key, recipient, status: "processing", attempts: 1, attemptedAt: now } });
      return true;
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "P2002") return false;
      throw error;
    }
  }
  if (existing.status === "sent") return false;
  const staleProcessing = existing.status === "processing" && now.getTime() - existing.attemptedAt.getTime() > 2 * 60 * 60 * 1000;
  if (existing.status !== "failed" && !staleProcessing) return false;
  const update = await prisma.financeReportDelivery.updateMany({
    where: { id: existing.id, status: existing.status, attemptedAt: existing.attemptedAt },
    data: { recipient, status: "processing", attempts: { increment: 1 }, attemptedAt: now, lastError: null },
  });
  return update.count === 1;
}

export async function runMonthlyFinanceReportJob() {
  const period = previousMonthFinanceReportPeriod(kigaliDateKey());
  if (!period) return { status: "not-due" as const, period: null };

  const [enabledSetting, recipientsSetting] = await Promise.all([
    prisma.systemSetting.findUnique({ where: { key: "finance_monthly_reports_enabled" }, select: { value: true } }),
    prisma.systemSetting.findUnique({ where: { key: "finance_monthly_report_recipients" }, select: { value: true } }),
  ]);
  if (!settingToBoolean(enabledSetting?.value, false)) return { status: "disabled" as const, period: period.key };
  const recipients = parseFinanceReportRecipients(typeof recipientsSetting?.value === "string" ? recipientsSetting.value : "");
  if (!recipients.length) throw new Error("Monthly finance reports are enabled but no recipient email is configured.");
  if (!getEmailConfiguration().configured) throw new Error(getEmailConfiguration().issue ?? "SMTP is not configured.");
  if (!await claimDelivery(period, recipients.join(", "))) return { status: "already-sent-or-in-progress" as const, period: period.key };

  try {
    const archive = await buildMonthlyFinanceArchive(period);
    const label = monthLabel(period);
    await sendEmailWithAttachments({
      to: recipients,
      subject: `Monthly finance reports backup - ${label}`,
      text: `The finance report backup for ${label} is attached as a ZIP archive. It contains the monthly summary, commitments, receipts, expenses, ledger, financial partners, and finance action plans.`,
      attachments: [{ filename: `finance-reports-${period.key}.zip`, content: archive, contentType: "application/zip" }],
    });
    await prisma.financeReportDelivery.update({
      where: { period: period.key },
      data: { status: "sent", sentAt: new Date(), lastError: null },
    });
    return { status: "sent" as const, period: period.key, recipients: recipients.length };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await prisma.financeReportDelivery.update({
      where: { period: period.key },
      data: { status: "failed", lastError: message.slice(0, 2_000) },
    });
    throw error;
  }
}
