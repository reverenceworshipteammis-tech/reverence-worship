import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentPeriod } from "@/lib/current-period";
import { resolvePeriodRange } from "@/lib/current-period-rules";
import { isTransientDatabaseError, withDatabaseRetry } from "@/lib/database-retry";
import { hasPermission } from "@/lib/mobile-access";
import { getMobileUserPermissions, mobileSession } from "@/lib/mobile-auth";
import { getPerformanceDateRange } from "@/lib/performance-date-range";
import { prisma } from "@/lib/prisma";
import { hasSuperAdminRole } from "@/lib/system-account-rules";
import { getUserPerformanceData } from "@/lib/user-performance";

function ids(value: string | null) {
  try { return JSON.parse(value ?? "[]") as unknown[]; } catch { return []; }
}

function announcementIsForUser(announcement: { targetType: string; targetRoles: string | null; targetUsers: string | null }, userId: number, roleIds: number[]) {
  if (announcement.targetType === "all") return true;
  if (announcement.targetType === "roles") return ids(announcement.targetRoles).some((value) => roleIds.includes(Number(value)));
  if (announcement.targetType === "users" || announcement.targetType === "filters") return ids(announcement.targetUsers).some((value) => Number(value) === userId);
  return false;
}

const formatDisplayDate = (value: Date | null | undefined) => {
  if (!value) return "";
  return new Intl.DateTimeFormat("en", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Kigali",
  }).format(value);
};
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
      return NextResponse.json({ unread_count: unreadCount, items: items.map((item) => ({ id: item.id, title: item.title, message: item.message, type: item.type, link: item.link, read: Boolean(item.readAt), created_at: item.createdAt.toISOString() })), next_cursor: results.length > limit ? items.at(-1)?.id ?? null : null }, { headers: { "Cache-Control": "no-store" } });
    }

    if (feature === "music") {
      const limit = pageSize(request);
      const cursor = cursorId(request);
      const query = new URL(request.url).searchParams.get("q")?.trim().slice(0, 300);
      const songId = Number(new URL(request.url).searchParams.get("id"));
      if (Number.isInteger(songId) && songId > 0) {
        const item = await withDatabaseRetry(() => prisma.song.findFirst({
          where: { id: songId, isArchived: false },
          select: { id: true, title: true, artist: true, tempo: true, youtubeLink: true, lyrics: true },
        }));
        if (!item) return NextResponse.json({ message: "Song not found." }, { status: 404 });
        return NextResponse.json({ item: { id: item.id, title: item.title, artist: item.artist, tempo: item.tempo, youtube_url: item.youtubeLink, lyrics: item.lyrics } }, { headers: { "Cache-Control": "no-store" } });
      }
      const results = await withDatabaseRetry(() => prisma.song.findMany({
        where: {
          isArchived: false,
          OR: query ? [
            { title: { contains: query, mode: "insensitive" } },
            { artist: { contains: query, mode: "insensitive" } },
            { lyrics: { contains: query, mode: "insensitive" } },
          ] : undefined,
        },
        orderBy: [{ title: "asc" }, { id: "asc" }],
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        select: { id: true, title: true, artist: true, tempo: true, youtubeLink: true, lyrics: true },
      }));
      const songs = results.slice(0, limit);
      return NextResponse.json({ next_cursor: results.length > limit ? songs.at(-1)?.id ?? null : null, items: songs.map((song) => ({ id: song.id, title: song.title, artist: song.artist, tempo: song.tempo, youtube_url: song.youtubeLink, lyrics: song.lyrics })) }, { headers: { "Cache-Control": "no-store" } });
    }

    if (feature === "contributions") {
      const [contributions, payments, eventPayments] = await withDatabaseRetry(() => Promise.all([
        prisma.contribution.findMany({ where: { userId: session.userId }, orderBy: { year: "desc" }, select: { id: true, year: true, annualAmount: true, status: true, notes: true } }),
        prisma.payment.findMany({ where: { userId: session.userId }, orderBy: { paymentDate: "desc" }, take: 50, select: { id: true, amount: true, paymentDate: true, paymentMethod: true, status: true, year: true } }),
        prisma.eventContributionPayment.findMany({ where: { userId: session.userId }, orderBy: { paymentDate: "desc" }, take: 50, select: { id: true, amount: true, paymentDate: true, paymentMethod: true, status: true, event: { select: { title: true } } } }),
      ]));
      return NextResponse.json({ contributions: contributions.map((item) => ({ id: item.id, year: item.year, annual_amount: Number(item.annualAmount ?? 0), status: item.status, notes: item.notes })), payments: payments.map((item) => ({ id: `payment-${item.id}`, title: `Contribution ${item.year}`, amount: Number(item.amount), date: date(item.paymentDate), method: item.paymentMethod, status: item.status })), event_payments: eventPayments.map((item) => ({ id: `event-${item.id}`, title: item.event.title, amount: Number(item.amount), date: date(item.paymentDate), method: item.paymentMethod, status: item.status })) }, { headers: { "Cache-Control": "no-store" } });
    }

    if (feature === "performance") {
      const searchParams = new URL(request.url).searchParams;
      const fromParam = searchParams.get("from") ?? undefined;
      const toParam = searchParams.get("to") ?? undefined;

      const user = await withDatabaseRetry(() => prisma.user.findFirst({
        where: { id: session.userId, status: "active", sessionVersion: session.sessionVersion },
        select: { id: true, roles: { select: { roleId: true, role: { select: { name: true } } } } },
      }));
      if (!user) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });

      const roleNames = user.roles.map(({ role }) => role.name);
      const { permissions } = await getMobileUserPermissions(user.id, user.roles);
      if (hasSuperAdminRole(roleNames) || !hasPermission(permissions, "performance")) {
        return NextResponse.json({ message: "Performance details are unavailable for this account." }, { status: 403 });
      }

      const period = await getCurrentPeriod();
      const year = period.year;
      const range = period.enabled
        ? resolvePeriodRange(period, fromParam, toParam)
        : getPerformanceDateRange(year, fromParam, toParam);
      const { disciplineRecords, attendanceRecords, payments, metrics } = await getUserPerformanceData(user.id, year, {
        from: range.fromDate,
        to: range.toDate,
        databaseFrom: range.databaseFromDate,
        databaseTo: range.databaseToDate,
        label: range.label,
      });

      return NextResponse.json({
        year,
        year_bounded: !period.enabled,
        from: range.from,
        to: range.to,
        range_label: range.label,
        metrics,
        records: {
          discipline: disciplineRecords.map((record) => ({
            id: record.id,
            date: formatDisplayDate(record.createdAt),
            title: record.title,
            description: record.description,
            type: record.type ?? "negative",
            points: record.points,
            status: record.status,
          })),
          attendance: attendanceRecords.map((record) => ({
            id: record.id,
            date: formatDisplayDate(record.sessionDate),
            session: record.sessionType,
            status: record.status,
            onTime: record.onTime,
            lateMinutes: record.lateMinutes,
            communicated: record.communicated,
            notes: record.notes,
          })),
          contribution: payments.map((payment) => ({
            id: payment.id,
            date: formatDisplayDate(payment.paymentDate ?? payment.createdAt),
            amount: Number(payment.amount ?? 0),
            term: payment.term,
            method: payment.paymentMethod,
            status: payment.status ?? "recorded",
            reference: payment.referenceNumber,
          })),
        },
      }, { headers: { "Cache-Control": "no-store" } });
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
  const parsed = z.object({
    notification_id: z.number().int().positive().optional(),
    mark_all_read: z.boolean().optional(),
    community_message_ids: z.array(z.number().int().positive()).max(50).optional(),
  }).safeParse(await request.json());
  if (!parsed.success || (
    !parsed.data.notification_id &&
    !parsed.data.mark_all_read &&
    !parsed.data.community_message_ids?.length
  )) return NextResponse.json({ message: "Choose a notification to update." }, { status: 400 });
  try {
    const user = await withDatabaseRetry(() => prisma.user.findFirst({ where: { id: session.userId, status: "active", sessionVersion: session.sessionVersion }, select: { id: true } }));
    if (!user) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });
    const result = await withDatabaseRetry(async () => {
      let notificationIds: number[] = [];
      if (parsed.data.mark_all_read) {
        await prisma.notification.updateMany({
          where: { userId: user.id, readAt: null },
          data: { readAt: new Date() },
        });
      } else if (parsed.data.notification_id) {
        const updated = await prisma.notification.updateMany({
          where: {
            id: parsed.data.notification_id,
            userId: user.id,
            readAt: null,
          },
          data: { readAt: new Date() },
        });
        if (updated.count) notificationIds = [parsed.data.notification_id];
      } else if (parsed.data.community_message_ids?.length) {
        const messageIds = [...new Set(parsed.data.community_message_ids)];
        const notifications = await prisma.notification.findMany({
          where: {
            userId: user.id,
            sourceType: "community_post",
            sourceId: { in: messageIds },
            readAt: null,
          },
          select: { id: true },
        });
        notificationIds = notifications.map(({ id }) => id);
        if (notificationIds.length) {
          await prisma.notification.updateMany({
            where: {
              userId: user.id,
              id: { in: notificationIds },
              readAt: null,
            },
            data: { readAt: new Date() },
          });
        }
      }
      const unreadCount = await prisma.notification.count({
        where: { userId: user.id, readAt: null },
      });
      return { notificationIds, unreadCount };
    });
    return NextResponse.json({
      ok: true,
      notification_ids: result.notificationIds,
      unread_count: result.unreadCount,
    });
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Mobile notification update failed.", error);
    return NextResponse.json({ message: "Unable to update notifications." }, { status: 503 });
  }
}
