import { NextResponse } from "next/server";
import { isTransientDatabaseError, withDatabaseRetry } from "@/lib/database-retry";
import { mobileAdminPermission } from "@/lib/mobile-admin";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const user = await mobileAdminPermission(request, "finance", "view");
  if (!user) return NextResponse.json({ message: "You do not have permission to view finance." }, { status: 403 });
  try {
    const [payments, events] = await withDatabaseRetry(() => Promise.all([
      prisma.payment.findMany({ where: { status: "completed" }, orderBy: { paymentDate: "desc" }, take: 50, select: { id: true, amount: true, paymentDate: true, paymentMethod: true, year: true, user: { select: { name: true } } } }),
      prisma.contributionEvent.findMany({ where: { status: "active" }, orderBy: { startDate: "desc" }, take: 30, select: { id: true, title: true, description: true, goalAmount: true, suggestedAmount: true, startDate: true, endDate: true } }),
    ]));
    return NextResponse.json({ payments: payments.map((item) => ({ id: item.id, member: item.user?.name ?? "Unassigned", amount: Number(item.amount), date: item.paymentDate.toISOString().slice(0, 10), method: item.paymentMethod, year: item.year })), events: events.map((item) => ({ id: item.id, title: item.title, description: item.description, goal_amount: Number(item.goalAmount), suggested_amount: Number(item.suggestedAmount ?? 0), start_date: item.startDate.toISOString().slice(0, 10), end_date: item.endDate?.toISOString().slice(0, 10) ?? null })) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Mobile finance overview failed.", error);
    return NextResponse.json({ message: "Unable to load finance data." }, { status: 503 });
  }
}
