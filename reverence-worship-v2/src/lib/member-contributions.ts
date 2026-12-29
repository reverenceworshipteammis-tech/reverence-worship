import "server-only";

import { canMemberCommitAnnualContribution, parseAnnualContributionAmount } from "@/lib/annual-contribution-rules";
import { calculateContributionRate, calculateContributionTermTarget } from "@/lib/finance-rules";
import { prisma } from "@/lib/prisma";
import { getCurrentPeriod } from "@/lib/current-period";
import { revalidatePath } from "next/cache";

function money(value: unknown) {
  return Number(value ?? 0);
}

function formatDate(date: Date | null) {
  if (!date) return "-";
  return new Intl.DateTimeFormat("en", { month: "short", day: "2-digit", year: "numeric" }).format(date);
}

function parseNumberArray(value: string | null | undefined, fallback: number[]) {
  if (!value) return fallback;
  try {
    const parsed = JSON.parse(value) as unknown;
    if (Array.isArray(parsed)) {
      const values = parsed.map(Number).filter((item) => Number.isFinite(item));
      return values.length ? values : fallback;
    }
    if (parsed && typeof parsed === "object") {
      const values = Object.values(parsed).map(Number).filter((item) => Number.isFinite(item));
      return values.length ? values : fallback;
    }
  } catch {
    return fallback;
  }
  return fallback;
}

function parsePercentageMap(value: string | null | undefined, termNumbers: number[]) {
  if (!value) return Object.fromEntries(termNumbers.map((term) => [String(term), 0]));

  try {
    const parsed = JSON.parse(value) as unknown;
    if (Array.isArray(parsed)) {
      return Object.fromEntries(termNumbers.map((term, index) => [String(term), Number(parsed[index]) || 0]));
    }
    if (parsed && typeof parsed === "object") {
      return Object.fromEntries(Object.entries(parsed).map(([key, item]) => [String(key), Number(item) || 0]));
    }
  } catch {
    return Object.fromEntries(termNumbers.map((term) => [String(term), 0]));
  }

  return Object.fromEntries(termNumbers.map((term) => [String(term), 0]));
}

function defaultPercentages(termNumbers: number[]) {
  const equal = Math.floor((100 / termNumbers.length) * 100) / 100;
  const values = Object.fromEntries(termNumbers.map((term) => [String(term), equal]));
  const total = Object.values(values).reduce((sum, value) => sum + value, 0);
  values[String(termNumbers[termNumbers.length - 1])] += 100 - total;
  return values;
}

export async function getContributionOverview(userId: number, year: string | undefined, canCreate: boolean) {
  const currentYear = (await getCurrentPeriod()).year;
  const [contributions, allPayments, termSettings, eventPayments] = await Promise.all([
    prisma.contribution.findMany({
      where: { userId },
      orderBy: { year: "desc" },
    }),
    prisma.payment.findMany({
      where: { userId, status: { not: "voided" } },
      orderBy: { paymentDate: "desc" },
    }),
    prisma.financeTermSetting.findMany({ orderBy: { currentYear: "desc" } }),
    prisma.eventContributionPayment.findMany({
      where: { userId, status: { not: "voided" } },
      select: {
        id: true, amount: true, paymentDate: true, paymentMethod: true, referenceNumber: true, status: true,
        event: { select: { title: true, year: true } },
      },
    }),
  ]);

  const years = Array.from(
    new Set([
      currentYear,
      ...contributions.map((item) => item.year),
      ...allPayments.map((item) => item.year),
      ...eventPayments.map((item) => item.event.year),
      ...termSettings.map((item) => item.currentYear).filter((year): year is number => Boolean(year)),
    ]),
  ).sort((a, b) => b - a);

  const selectedYear = year && years.includes(Number(year))
    ? Number(year)
    : years.includes(currentYear) ? currentYear : years[0] ?? currentYear;
  const contribution = contributions.find((item) => item.year === selectedYear);
  const payments = allPayments.filter((item) => item.year === selectedYear);
  const setting = termSettings.find((item) => item.currentYear === selectedYear);
  const settingTerms = setting?.numberOfTerms ?? 3;
  const fallbackTerms = Array.from({ length: settingTerms }, (_, index) => index + 1);
  const termNumbers = parseNumberArray(setting?.termNumbers, fallbackTerms);
  const percentages = parsePercentageMap(setting?.termPercentages, termNumbers);
  const finalPercentages = Object.values(percentages).some((value) => value > 0) ? percentages : defaultPercentages(termNumbers);
  const annualAmount = money(contribution?.annualAmount);
  const termPercentages = termNumbers.map((term) => Number(finalPercentages[String(term)] ?? 0));

  const terms = termNumbers.map((term, index) => {
    const percentage = termPercentages[index];
    const target = calculateContributionTermTarget(annualAmount, percentage);
    const termPayments = payments.filter((payment) => payment.term === term);
    const paid = termPayments.reduce((sum, payment) => sum + money(payment.amount), 0);
    const remaining = Math.max(target - paid, 0);
    const progress = target > 0 ? Math.min(100, Math.round((paid / target) * 100)) : 0;
    const status = target > 0 && paid >= target ? "completed" : paid > 0 ? "partial" : "pending";
    const latestPayment = termPayments[0];
    return { term, percentage, target, paid, remaining, progress, status, lastPaymentDate: latestPayment ? formatDate(latestPayment.paymentDate) : null };
  });

  const totalRequired = annualAmount;
  const totalPaid = payments.reduce((sum, payment) => sum + money(payment.amount), 0);
  const remainingAmount = Math.max(totalRequired - totalPaid, 0);
  const progressPercent = calculateContributionRate(totalPaid, totalRequired);

  // Events belong in the history but do not pay down the annual commitment.
  const history = [
    ...payments.map((payment) => ({
      id: "term-" + payment.id,
      title: payment.term == null ? "Payment" : "Term " + payment.term,
      isEvent: false,
      notes: payment.notes,
      payment,
    })),
    ...eventPayments.filter((payment) => payment.event.year === selectedYear).map((payment) => ({
      id: "event-" + payment.id,
      title: payment.event.title,
      isEvent: true,
      notes: null,
      payment,
    })),
  ].sort((a, b) => b.payment.paymentDate.getTime() - a.payment.paymentDate.getTime() || b.payment.id - a.payment.id);
  return {
    currentYear: selectedYear,
    availableYears: years,
    annualAmount,
    totalRequired,
    totalPaid,
    remainingAmount,
    progressPercent,
    hasContribution: Boolean(contribution),
    canCommit: canCreate && Boolean(setting),
    commitmentEnabled: canMemberCommitAnnualContribution(setting),
    terms,
    payments: history.map(({ id, title, isEvent, payment, notes }) => ({
      id, title, isEvent, notes,
      referenceNumber: payment.referenceNumber,
      status: payment.status,
      amount: money(payment.amount),
      paymentMethod: payment.paymentMethod ?? "cash",
      paymentDate: formatDate(payment.paymentDate),
    })),
  };
}

export async function saveAnnualCommitment(userId: number, year: number, amount: string) {
  const annualAmount = parseAnnualContributionAmount(amount);

  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    return { ok: false, message: "Please select a valid contribution year." };
  }

  if (annualAmount === null) {
    return { ok: false, message: "Enter an annual contribution greater than zero, with no more than two decimal places." };
  }

  const termSetting = await prisma.financeTermSetting.findFirst({
    where: { currentYear: year },
    select: { id: true, allowMemberCommitment: true },
  });

  if (!termSetting) {
    return { ok: false, message: `Contribution terms have not been configured for ${year}. Please contact the finance team.` };
  }

  if (!canMemberCommitAnnualContribution(termSetting)) {
    return { ok: false, message: `Member contribution commitments are currently closed for ${year}. Please contact the finance team.` };
  }

  const contribution = await prisma.contribution.upsert({
    where: { userId_year: { userId, year } },
    update: { annualAmount, status: "active" },
    create: {
      userId,
      annualAmount,
      year,
      status: "active",
      createdBy: userId,
    },
    select: { id: true },
  });

  await prisma.activityLog.create({
    data: {
      userId,
      action: "contribution.self_committed",
      module: "finance",
      metadata: { contributionId: contribution.id, year, annualAmount },
    },
  });

  revalidatePath("/admin/contributions");
  revalidatePath("/admin/dashboard");
  revalidatePath("/admin/performance");
  revalidatePath("/admin/finance");

  return {
    ok: true,
    message: `Your ${year} annual contribution commitment has been saved.`,
  };
}
