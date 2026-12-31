import { NextResponse } from "next/server";
import {
  isTransientDatabaseError,
  withDatabaseRetry,
} from "@/lib/database-retry";
import { mobileAdminPermission } from "@/lib/mobile-admin";
import { prisma } from "@/lib/prisma";
import { getCurrentPeriod } from "@/lib/current-period";
import { calculateAvailableBalance } from "@/lib/finance-rules";
import { excludeSuperAdminUserWhere } from "@/lib/system-account-rules";

export async function GET(request: Request) {
  const user = await mobileAdminPermission(request, "finance", "view");
  if (!user)
    return NextResponse.json(
      { message: "You do not have permission to view finance." },
      { status: 403 },
    );
  try {
    const currentPeriod = await getCurrentPeriod();
    const completed = { status: "completed", year: currentPeriod.year };
    const period = { gte: currentPeriod.databaseFromDate, lte: currentPeriod.databaseToDate };
    const inPeriod = { paymentDate: period, status: { not: "voided" } };
    const [payments, events, contributions, expenses, families, activeUsers,
      paymentGroups, expenseGroups, activeEvents, settings, members, eventPayments, gifts, sponsors] =
      await withDatabaseRetry(() =>
        Promise.all([
          prisma.payment.findMany({
            where: completed,
            orderBy: [{ paymentDate: "desc" }, { id: "desc" }],
            take: 500,
            select: {
              id: true,
              userId: true,
              amount: true,
              paymentDate: true,
              paymentMethod: true,
              term: true,
              notes: true,
              creator: { select: { name: true } },
              year: true,
              user: {
                select: {
                  name: true,
                  familyMembership: {
                    select: { family: { select: { name: true } } },
                  },
                },
              },
            },
          }),
          prisma.contributionEvent.findMany({
            where: { status: "active" },
            orderBy: { startDate: "desc" },
            take: 30,
            select: {
              id: true,
              title: true,
              description: true,
              goalAmount: true,
              suggestedAmount: true,
              startDate: true,
              endDate: true,
            },
          }),
          prisma.contribution.findMany({
            where: { year: currentPeriod.year },
            orderBy: [{ user: { name: "asc" } }, { createdAt: "desc" }],
            select: {
              id: true,
              userId: true,
              annualAmount: true,
              status: true,
              year: true,
              user: {
                select: {
                  name: true,
                  familyMembership: {
                    select: { family: { select: { name: true } } },
                  },
                },
              },
            },
          }),
          prisma.expense.findMany({
            orderBy: { date: "desc" },
            take: 100,
            select: {
              id: true,
              category: true,
              description: true,
              amount: true,
              date: true,
              status: true,
              year: true,
              approver: { select: { name: true } },
            },
          }),
          prisma.family.findMany({
            orderBy: { name: "asc" },
            select: {
              name: true,
              members: {
                where: { status: "active" },
                select: { userId: true },
              },
            },
          }),
          prisma.user.findMany({
            where: { status: "active", ...excludeSuperAdminUserWhere() },
            orderBy: { name: "asc" },
            select: {
              id: true,
              name: true,
              familyMembership: {
                select: { family: { select: { name: true } } },
              },
            },
          }),
          // Summary and member totals must not depend on the recent list limits.
          prisma.payment.groupBy({
            by: ["userId", "term"],
            where: completed,
            _sum: { amount: true },
            _count: { _all: true },
          }),
          prisma.expense.groupBy({
            by: ["status"],
            where: { date: period },
            _sum: { amount: true },
          }),
          prisma.contributionEvent.count({ where: { status: "active" } }),
          prisma.financeTermSetting.findFirst({
            where: { currentYear: currentPeriod.year },
            select: { openingBalance: true },
          }),
          // Match the website's current balance, including periods spanning two calendar years.
          prisma.payment.aggregate({ where: inPeriod, _sum: { amount: true } }),
          prisma.eventContributionPayment.aggregate({ where: inPeriod, _sum: { amount: true } }),
          prisma.gift.aggregate({ where: { date: period }, _sum: { receivedAmount: true } }),
          prisma.sponsorPayment.aggregate({ where: { paymentDate: period }, _sum: { amount: true } }),
        ]),
      );
    const paymentTotals = new Map<
      string,
      { total: number; terms: Record<number, number> }
    >();
    let paymentCount = 0;
    for (const payment of paymentGroups) {
      const amount = Number(payment._sum.amount ?? 0);
      paymentCount += payment._count._all;
      if (payment.userId == null) continue;
      const key = `${payment.userId}:${currentPeriod.year}`;
      const current = paymentTotals.get(key) ?? { total: 0, terms: {} };
      current.total += amount;
      if (payment.term)
        current.terms[payment.term] =
          (current.terms[payment.term] ?? 0) + amount;
      paymentTotals.set(key, current);
    }
    const openingBalance = Number(settings?.openingBalance ?? 0);
    const received = Number(members._sum.amount ?? 0);
    const eventIncome = Number(eventPayments._sum.amount ?? 0);
    const giftIncome = Number(gifts._sum.receivedAmount ?? 0);
    const sponsorIncome = Number(sponsors._sum.amount ?? 0);
    const expenseTotals = expenseGroups.map((group) => ({
      status: group.status ?? "pending",
      amount: Number(group._sum.amount ?? 0),
    }));
    const accountBalance = calculateAvailableBalance({
      openingBalance,
      memberIncome: received + eventIncome,
      giftIncome,
      sponsorIncome,
      expenses: expenseTotals,
    });
    const familyByUser = new Map<number, string>();
    for (const family of families)
      for (const member of family.members)
        familyByUser.set(member.userId, family.name);
    const contributionByUser = new Map(
      contributions.map((item) => [item.userId, item]),
    );
    return NextResponse.json(
      {
        summary: {
          year: currentPeriod.year,
          period: currentPeriod.label,
          accountBalance,
          openingBalance,
          eventIncome,
          giftIncome,
          sponsorIncome,
          received,
          paymentCount,
          approved: expenseTotals.reduce((sum, item) =>
            ["approved", "void_pending"].includes(item.status) ? sum + item.amount : sum, 0),
          pending: expenseTotals.reduce((sum, item) =>
            item.status === "pending" ? sum + item.amount : sum, 0),
          activeEvents,
        },
        families: families.map((family) => family.name),
        payments: payments.map((item) => ({
          id: item.id,
          member: item.user?.name ?? "Unassigned",
          family: item.user?.familyMembership?.family?.name ?? null,
          amount: Number(item.amount),
          date: item.paymentDate.toISOString().slice(0, 10),
          method: item.paymentMethod,
          year: item.year,
          term: item.term,
          notes: item.notes,
          recorded_by: item.creator?.name ?? null,
        })),
        events: events.map((item) => ({
          id: item.id,
          title: item.title,
          description: item.description,
          goal_amount: Number(item.goalAmount),
          suggested_amount: Number(item.suggestedAmount ?? 0),
          start_date: item.startDate.toISOString().slice(0, 10),
          end_date: item.endDate?.toISOString().slice(0, 10) ?? null,
        })),
        contributions: activeUsers.map((user) => {
          const item = contributionByUser.get(user.id);
          const annualAmount = Number(item?.annualAmount ?? 0);
          const paid = paymentTotals.get(
            `${user.id}:${currentPeriod.year}`,
          ) ?? {
            total: 0,
            terms: {},
          };
          return {
            id: item?.id ?? -user.id,
            user_id: user.id,
            member: user.name,
            family:
              familyByUser.get(user.id) ??
              user.familyMembership?.family?.name ??
              null,
            annual_amount: annualAmount,
            paid_amount: paid.total,
            term_amounts: paid.terms,
            status: item?.status ?? "active",
            year: currentPeriod.year,
          };
        }),
        expenses: expenses.map((item) => ({
          id: item.id,
          category: item.category,
          description: item.description,
          amount: Number(item.amount),
          date: item.date?.toISOString().slice(0, 10) ?? null,
          status: item.status ?? "pending",
          year: item.year,
          approver: item.approver?.name ?? null,
        })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (!isTransientDatabaseError(error))
      console.error("Mobile finance overview failed.", error);
    return NextResponse.json(
      { message: "Unable to load finance data." },
      { status: 503 },
    );
  }
}
