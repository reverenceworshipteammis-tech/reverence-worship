import { NextResponse } from "next/server";
import { z } from "zod";
import { isTransientDatabaseError, withDatabaseRetry } from "@/lib/database-retry";
import { mobileSession } from "@/lib/mobile-auth";
import { PERMISSION_REQUEST_SUBMITTED_MESSAGE } from "@/lib/permission-notification-copy";
import { notifyUsers, userIdsWithPermission } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";

const requestSchema = z.object({
  type: z.string().trim().min(1).max(80),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().trim().min(3).max(2000),
});

async function member(request: Request) {
  const session = mobileSession(request);
  if (!session) return null;
  return withDatabaseRetry(() => prisma.user.findFirst({
    where: { id: session.userId, status: "active", sessionVersion: session.sessionVersion },
    select: { id: true, allowPermissionRequests: true },
  }));
}

export async function GET(request: Request) {
  try {
    const user = await member(request);
    if (!user) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });
    const items = await withDatabaseRetry(() => prisma.permissionRequest.findMany({
      where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 30,
      select: { id: true, type: true, startDate: true, endDate: true, reason: true, status: true, rejectionReason: true, createdAt: true },
    }));
    return NextResponse.json({
      allowed: user.allowPermissionRequests !== false,
      items: items.map((item) => ({ id: item.id, type: item.type, start_date: item.startDate.toISOString().slice(0, 10), end_date: item.endDate.toISOString().slice(0, 10), reason: item.reason, status: item.status, rejection_reason: item.rejectionReason, created_at: item.createdAt.toISOString() })),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Mobile permission list failed.", error);
    return NextResponse.json({ message: "Unable to load permission requests." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await member(request);
    if (!user) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });
    if (user.allowPermissionRequests === false) return NextResponse.json({ message: "Permission requests are unavailable for this account." }, { status: 403 });
    const parsed = requestSchema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ message: "Enter a type, valid dates, and a reason." }, { status: 400 });
    if (parsed.data.end_date < parsed.data.start_date) return NextResponse.json({ message: "The end date cannot be before the start date." }, { status: 400 });
    const item = await withDatabaseRetry(() => prisma.permissionRequest.create({ data: {
      userId: user.id, type: parsed.data.type, startDate: new Date(`${parsed.data.start_date}T00:00:00.000Z`), endDate: new Date(`${parsed.data.end_date}T00:00:00.000Z`), reason: parsed.data.reason, status: "pending",
    } }));
    await notifyUsers({ userIds: await userIdsWithPermission("discipline", "approve-permission-requests"), type: "permission", title: "Permission request submitted", message: PERMISSION_REQUEST_SUBMITTED_MESSAGE, link: "/admin/discipline?tab=permission&status=pending", sourceType: "permission_request", sourceId: item.id, dedupeKey: `permission:${item.id}:submitted`, includeConfiguredRecipients: true });
    return NextResponse.json({ ok: true, item: { id: item.id, type: item.type, start_date: parsed.data.start_date, end_date: parsed.data.end_date, reason: item.reason, status: item.status, rejection_reason: null, created_at: item.createdAt.toISOString() } }, { status: 201 });
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Mobile permission request failed.", error);
    return NextResponse.json({ message: "Unable to submit your permission request." }, { status: 503 });
  }
}
