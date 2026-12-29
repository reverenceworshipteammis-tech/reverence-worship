import { NextResponse } from "next/server";
import { z } from "zod";
import { isTransientDatabaseError, withDatabaseRetry } from "@/lib/database-retry";
import { mobileAdminPermission } from "@/lib/mobile-admin";
import { notifyUsers, userIdsForAnnouncement } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { excludeSuperAdminUserWhere } from "@/lib/system-account-rules";

const announcementSchema = z.object({
  title: z.string().trim().min(2).max(160),
  content: z.string().trim().min(2).max(5000),
  priority: z.enum(["normal", "high", "urgent"]).default("normal"),
  status: z.enum(["active", "scheduled", "draft", "archived"]).default("active"),
  scheduledDate: z.string().optional().nullable(),
  expiryDate: z.string().optional().nullable(),
  targetType: z.enum(["all", "roles", "users", "filters"]).default("all"),
  targetRoles: z.array(z.number().int().positive()).default([]),
  targetUsers: z.array(z.number().int().positive()).default([]),
  targetAudience: z.string().optional().nullable(),
});
const pageSize = (request: Request) => Math.min(Math.max(Number(new URL(request.url).searchParams.get("limit")) || 30, 1), 50);
const cursorId = (request: Request) => {
  const value = Number(new URL(request.url).searchParams.get("cursor"));
  return Number.isInteger(value) && value > 0 ? value : undefined;
};

export async function GET(request: Request) {
  const user = await mobileAdminPermission(request, "announcements", "view");
  if (!user) return NextResponse.json({ message: "You do not have permission to view announcements." }, { status: 403 });
  try {
    const limit = pageSize(request); const cursor = cursorId(request);
    const [results, roles, users] = await Promise.all([
      withDatabaseRetry(() => prisma.announcement.findMany({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: limit + 1, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}), include: { reads: { select: { userId: true, readAt: true, user: { select: { id: true, name: true, email: true } } } } } })),
      prisma.role.findMany({ where: { name: { not: "super-admin" } }, orderBy: { displayName: "asc" }, select: { id: true, displayName: true } }),
      prisma.user.findMany({ where: excludeSuperAdminUserWhere(), orderBy: { name: "asc" }, take: 500, select: { id: true, name: true, email: true, status: true, gender: true, maritalStatus: true, membershipType: true, roles: { select: { roleId: true } } } }),
    ]);
    const items = results.slice(0, limit);
    const deliveries = await prisma.notification.findMany({ where: { sourceType: "announcement", sourceId: { in: items.map((item) => item.id) } }, select: { sourceId: true, userId: true }, distinct: ["sourceId", "userId"] });
    const deliveredById = new Map<number, number>();
    for (const delivery of deliveries) if (delivery.sourceId !== null) deliveredById.set(delivery.sourceId, (deliveredById.get(delivery.sourceId) ?? 0) + 1);
    return NextResponse.json({ items: items.map((item) => { const delivered = deliveredById.get(item.id) ?? item.reads.length; return { ...item, created_at: item.createdAt.toISOString(), published_at: item.publishedAt?.toISOString() ?? null, scheduled_date: item.scheduledDate?.toISOString() ?? null, expiry_date: item.expiryDate?.toISOString() ?? null, read_count: item.reads.length, delivered_count: delivered, read_rate: delivered ? Math.round((item.reads.length / delivered) * 100) : 0, readers: item.reads.map((read) => ({ ...read.user, read_at: read.readAt.toISOString() })) }; }), roles, users, next_cursor: results.length > limit ? items.at(-1)?.id ?? null : null }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Mobile announcement list failed.", error);
    return NextResponse.json({ message: "Unable to load announcements." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const user = await mobileAdminPermission(request, "announcements", "create");
  if (!user) return NextResponse.json({ message: "You do not have permission to create announcements." }, { status: 403 });
  try {
    const parsed = announcementSchema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ message: parsed.error.issues[0]?.message ?? "Invalid announcement." }, { status: 400 });
    const active = parsed.data.status === "active";
    const announcement = await withDatabaseRetry(() => prisma.announcement.create({ data: { title: parsed.data.title, content: parsed.data.content, priority: parsed.data.priority, status: parsed.data.status, scheduledDate: parsed.data.scheduledDate ? new Date(`${parsed.data.scheduledDate}T12:00:00.000Z`) : null, expiryDate: parsed.data.expiryDate ? new Date(`${parsed.data.expiryDate}T12:00:00.000Z`) : null, targetType: parsed.data.targetType, targetRoles: parsed.data.targetType === "roles" ? JSON.stringify(parsed.data.targetRoles) : null, targetUsers: parsed.data.targetType === "users" || parsed.data.targetType === "filters" ? JSON.stringify(parsed.data.targetUsers) : null, targetAudience: parsed.data.targetAudience ?? (parsed.data.targetType === "all" ? "All Users" : null), createdBy: user.id, publishedBy: active ? user.id : null, publishedAt: active ? new Date() : null } }));
    if (active) await notifyUsers({ userIds: await userIdsForAnnouncement(announcement.targetType, announcement.targetRoles, announcement.targetUsers), type: "announcement", title: announcement.title, message: announcement.content, link: "/admin/announcements", sourceType: "announcement", sourceId: announcement.id, dedupeKey: `announcement:${announcement.id}:${announcement.updatedAt.getTime()}`, sendEmail: false, includeConfiguredRecipients: true });
    return NextResponse.json({ item: { id: announcement.id, title: announcement.title, content: announcement.content, status: announcement.status, priority: announcement.priority, targetType: announcement.targetType, created_at: announcement.createdAt.toISOString(), published_at: announcement.publishedAt?.toISOString() ?? null } }, { status: 201 });
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Mobile announcement creation failed.", error);
    return NextResponse.json({ message: "Unable to publish the announcement." }, { status: 503 });
  }
}

export async function PATCH(request: Request) {
  const payload = await request.json().catch(() => ({}));
  const id = Number(payload.id);
  const action = payload.action as string | undefined;
  const permission = action === "publish" || action === "email" ? "publish" : "edit";
  const user = await mobileAdminPermission(request, "announcements", permission);
  if (!user) return NextResponse.json({ message: `You do not have permission to ${permission} announcements.` }, { status: 403 });
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ message: "Announcement not found." }, { status: 404 });
  const current = await prisma.announcement.findUnique({ where: { id } });
  if (!current) return NextResponse.json({ message: "Announcement not found." }, { status: 404 });
  if (action === "publish") {
    const updated = await prisma.announcement.update({ where: { id }, data: { status: "active", publishedBy: user.id, publishedAt: new Date() } });
    await notifyUsers({ userIds: await userIdsForAnnouncement(updated.targetType, updated.targetRoles, updated.targetUsers), type: "announcement", title: updated.title, message: updated.content, link: "/admin/announcements", sourceType: "announcement", sourceId: updated.id, dedupeKey: `announcement:${updated.id}:published:${updated.updatedAt.getTime()}`, sendEmail: false, includeConfiguredRecipients: true });
    return NextResponse.json({ ok: true });
  }
  if (action === "unpublish") {
    await prisma.announcement.update({ where: { id }, data: { status: "draft", publishedBy: null, publishedAt: null } });
    return NextResponse.json({ ok: true });
  }
  if (action === "email") {
    if (current.status !== "active") return NextResponse.json({ message: "Publish the announcement before sending it by email." }, { status: 400 });
    await notifyUsers({ userIds: await userIdsForAnnouncement(current.targetType, current.targetRoles, current.targetUsers), type: "announcement", title: current.title, message: current.content, link: "/admin/announcements", sourceType: "announcement", sourceId: current.id, dedupeKey: `announcement:${current.id}:email:${current.updatedAt.getTime()}`, sendEmail: true, includeConfiguredRecipients: true });
    await prisma.announcement.update({ where: { id }, data: { emailSent: true } });
    return NextResponse.json({ ok: true });
  }
  const parsed = announcementSchema.partial().safeParse(payload);
  if (!parsed.success) return NextResponse.json({ message: parsed.error.issues[0]?.message ?? "Invalid announcement." }, { status: 400 });
  const data = parsed.data;
  const updated = await prisma.announcement.update({ where: { id }, data: { ...(data.title !== undefined ? { title: data.title } : {}), ...(data.content !== undefined ? { content: data.content } : {}), ...(data.priority !== undefined ? { priority: data.priority } : {}), ...(data.status !== undefined ? { status: data.status, publishedBy: data.status === "active" ? user.id : null, publishedAt: data.status === "active" ? new Date() : null } : {}), ...(data.scheduledDate !== undefined ? { scheduledDate: data.scheduledDate ? new Date(`${data.scheduledDate}T12:00:00.000Z`) : null } : {}), ...(data.expiryDate !== undefined ? { expiryDate: data.expiryDate ? new Date(`${data.expiryDate}T12:00:00.000Z`) : null } : {}) } });
  return NextResponse.json({ ok: true, item: updated });
}

export async function DELETE(request: Request) {
  const user = await mobileAdminPermission(request, "announcements", "delete");
  if (!user) return NextResponse.json({ message: "You do not have permission to delete announcements." }, { status: 403 });
  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ message: "Announcement not found." }, { status: 404 });
  await prisma.announcement.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
