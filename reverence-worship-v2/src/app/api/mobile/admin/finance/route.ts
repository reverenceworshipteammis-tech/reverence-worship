import { NextResponse } from "next/server";
import {
  isTransientDatabaseError,
  withDatabaseRetry,
} from "@/lib/database-retry";
import { mobileAdminPermission } from "@/lib/mobile-admin";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const user = await mobileAdminPermission(request, "finance", "view");
  if (!user)
    return NextResponse.json(
      { message: "You do not have permission to view finance." },
      { status: 403 },
    );
  try {
    const [payments, events, contributions, expenses, families] =
      await withDatabaseRetry(() =>
        Promise.all([
          prisma.payment.findMany({
            where: { status: "completed" },
            orderBy: { paymentDate: "desc" },
            take: 500,
            select: {
              id: true,
              userId: true,
              amount: true,
              paymentDate: true,
              paymentMethod: true,
              term: true,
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
            orderBy: { createdAt: "desc" },
            take: 100,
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
        ]),
      );
    const paymentTotals = new Map<
      string,
      { total: number; terms: Record<number, number> }
    >();
    for (const payment of payments) {
      if (payment.userId == null) continue;
      const key = `${payment.userId}:${payment.year}`;
      const current = paymentTotals.get(key) ?? { total: 0, terms: {} };
      current.total += Number(payment.amount);
      if (payment.term)
        current.terms[payment.term] =
          (current.terms[payment.term] ?? 0) + Number(payment.amount);
      paymentTotals.set(key, current);
    }
    const familyByUser = new Map<number, string>();
    for (const family of families)
      for (const member of family.members)
        familyByUser.set(member.userId, family.name);
    return NextResponse.json(
      {
        families: families.map((family) => family.name),
        payments: payments.map((item) => ({
          id: item.id,
          member: item.user?.name ?? "Unassigned",
          family: item.user?.familyMembership?.family?.name ?? null,
          amount: Number(item.amount),
          date: item.paymentDate.toISOString().slice(0, 10),
          method: item.paymentMethod,
          year: item.year,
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
        contributions: contributions.map((item) => {
          const paid = paymentTotals.get(`${item.userId}:${item.year}`) ?? {
            total: 0,
            terms: {},
          };
          return {
            id: item.id,
            user_id: item.userId,
            member: item.user?.name ?? "Unassigned",
            family:
              familyByUser.get(item.userId) ??
              item.user?.familyMembership?.family?.name ??
              null,
            annual_amount: Number(item.annualAmount ?? 0),
            paid_amount: paid.total,
            term_amounts: paid.terms,
            status: item.status ?? "active",
            year: item.year,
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
