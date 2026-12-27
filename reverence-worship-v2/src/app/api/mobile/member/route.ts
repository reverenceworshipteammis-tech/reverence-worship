import { NextResponse } from "next/server";
import { z } from "zod";
import { isTransientDatabaseError, withDatabaseRetry } from "@/lib/database-retry";
import { mobileSession } from "@/lib/mobile-auth";
import { prisma } from "@/lib/prisma";

function ids(value: string | null) {
  try { return JSON.parse(value ?? "[]") as unknown[]; } catch { return []; }
}

function announcementIsForUser(announcement: { targetType: string; targetRoles: string | null; targetUsers: string | null }, userId: number, roleIds: number[]) {
  if (announcement.targetType === "all") return true;
  if (announcement.targetType === "roles") return ids(announcement.targetRoles).some((value) => roleIds.includes(Number(value)));
  if (announcement.targetType === "users" || announcement.targetType === "filters") return ids(announcement.targetUsers).some((value) => Number(value) === userId);
  return false;
}

const date = (value: Date | null) => value?.toISOString().slice(0, 10) ?? null;
const pageSize = (request: Request) => Math.min(Math.max(Number(new URL(request.url).searchParams.get("limit")) || 30, 1), 50);
const cursorId = (request: Request) => {
  const value = Number(new URL(request.url).searchParams.get("cursor"));
  return Number.isInteger(value) && value > 0 ? value : undefined;
};

export async function GET(request: Request) {
  const session = mobileSession(request);
  if (!session) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });
  const feature = new URL(request.url).searchParams.get("feature");

  try {
    if (feature === "notifications") {
      const limit = pageSize(request); const cursor = cursorId(request);
      const [results, unreadCount] = await withDatabaseRetry(() => Promise.all([prisma.notification.findMany({ where: { userId: session.userId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: limit + 1, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) }), prisma.notification.count({ where: { userId: session.userId, readAt: null } })]));
      const items = results.slice(0, limit);
      return NextResponse.json({ unread_count: unreadCount, items: items.map((item) => ({ id: item.id, title: item.title, message: item.message, type: item.type, read: Boolean(item.readAt), created_at: item.createdAt.toISOString() })), next_cursor: results.length > limit ? items.at(-1)?.id ?? null : null }, { headers: { "Cache-Control": "no-store" } });
    }

    if (feature === "music") {
      const songs = await withDatabaseRetry(() => prisma.song.findMany({ where: { isArchived: false }, orderBy: { title: "asc" }, take: 100, select: { id: true, title: true, artist: true, tempo: true, youtubeLink: true } }));
      return NextResponse.json({ items: songs.map((song) => ({ id: song.id, title: song.title, artist: song.artist, tempo: song.tempo, youtube_url: song.youtubeLink })) }, { headers: { "Cache-Control": "no-store" } });
    }

    if (feature === "contributions") {
      const [contributions, payments, eventPayments] = await withDatabaseRetry(() => Promise.all([
        prisma.contribution.findMany({ where: { userId: session.userId }, orderBy: { year: "desc" }, select: { id: true, year: true, annualAmount: true, status: true, notes: true } }),
        prisma.payment.findMany({ where: { userId: session.userId }, orderBy: { paymentDate: "desc" }, take: 50, select: { id: true, amount: true, paymentDate: true, paymentMethod: true, status: true, year: true } }),
        prisma.eventContributionPayment.findMany({ where: { userId: session.userId }, orderBy: { paymentDate: "desc" }, take: 50, select: { id: true, amount: true, paymentDate: true, paymentMethod: true, status: true, event: { select: { title: true } } } }),
      ]));
      return NextResponse.json({ contributions: contributions.map((item) => ({ id: item.id, year: item.year, annual_amount: Number(item.annualAmount ?? 0), status: item.status, notes: item.notes })), payments: payments.map((item) => ({ id: `payment-${item.id}`, title: `Contribution ${item.year}`, amount: Number(item.amount), date: date(item.paymentDate), method: item.paymentMethod, status: item.status })), event_payments: eventPayments.map((item) => ({ id: `event-${item.id}`, title: item.event.title, amount: Number(item.amount), date: date(item.paymentDate), method: item.paymentMethod, status: item.status })) }, { headers: { "Cache-Control": "no-store" } });
    }

    if (feature === "announcements") {
      const [user, announcements] = await withDatabaseRetry(() => Promise.all([
        prisma.user.findFirst({ where: { id: session.userId, status: "active", sessionVersion: session.sessionVersion }, select: { roles: { select: { roleId: true } } } }),
        prisma.announcement.findMany({ where: { status: "active", OR: [{ expiryDate: null }, { expiryDate: { gte: new Date() } }] }, orderBy: { createdAt: "desc" }, take: 50, select: { id: true, title: true, content: true, type: true, priority: true, scheduledDate: true, createdAt: true, targetType: true, targetRoles: true, targetUsers: true } }),
      ]));
      if (!user) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });
      const roleIds = user.roles.map((role) => role.roleId);
      return NextResponse.json({ items: announcements.filter((item) => announcementIsForUser(item, session.userId, roleIds)).map((item) => ({ id: item.id, title: item.title, content: item.content, type: item.type, priority: item.priority, date: date(item.scheduledDate) ?? item.createdAt.toISOString() })) }, { headers: { "Cache-Control": "no-store" } });
    }

    return NextResponse.json({ message: "Choose a valid member feature." }, { status: 400 });
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Mobile member feature failed.", error);
    return NextResponse.json({ message: "This feature is temporarily unavailable. Please try again shortly." }, { status: 503 });
  }
}

export async function PATCH(request: Request) {
  const session = mobileSession(request);
  if (!session) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });
  const parsed = z.object({ notification_id: z.number().int().positive().optional(), mark_all_read: z.boolean().optional() }).safeParse(await request.json());
  if (!parsed.success || (!parsed.data.notification_id && !parsed.data.mark_all_read)) return NextResponse.json({ message: "Choose a notification to update." }, { status: 400 });
  try {
    const user = await withDatabaseRetry(() => prisma.user.findFirst({ where: { id: session.userId, status: "active", sessionVersion: session.sessionVersion }, select: { id: true } }));
    if (!user) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });
    await withDatabaseRetry(() => prisma.notification.updateMany({ where: { userId: user.id, readAt: null, ...(parsed.data.notification_id ? { id: parsed.data.notification_id } : {}) }, data: { readAt: new Date() } }));
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Mobile notification update failed.", error);
    return NextResponse.json({ message: "Unable to update notifications." }, { status: 503 });
  }
}
