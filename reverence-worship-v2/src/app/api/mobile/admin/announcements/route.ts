import { NextResponse } from "next/server";
import { z } from "zod";
import { isTransientDatabaseError, withDatabaseRetry } from "@/lib/database-retry";
import { mobileAdminPermission } from "@/lib/mobile-admin";
import { notifyUsers, userIdsForAnnouncement } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";

const createSchema = z.object({ title: z.string().trim().min(2).max(160), content: z.string().trim().min(2).max(5000), priority: z.enum(["normal", "high", "urgent"]).default("normal") });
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
    const results = await withDatabaseRetry(() => prisma.announcement.findMany({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: limit + 1, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}), select: { id: true, title: true, content: true, status: true, priority: true, targetType: true, createdAt: true, publishedAt: true } }));
    const items = results.slice(0, limit);
    return NextResponse.json({ items: items.map((item) => ({ ...item, created_at: item.createdAt.toISOString(), published_at: item.publishedAt?.toISOString() ?? null })), next_cursor: results.length > limit ? items.at(-1)?.id ?? null : null }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Mobile announcement list failed.", error);
    return NextResponse.json({ message: "Unable to load announcements." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const user = await mobileAdminPermission(request, "announcements", "create");
  if (!user) return NextResponse.json({ message: "You do not have permission to create announcements." }, { status: 403 });
  try {
    const parsed = createSchema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ message: parsed.error.issues[0]?.message ?? "Invalid announcement." }, { status: 400 });
    const announcement = await withDatabaseRetry(() => prisma.announcement.create({ data: { title: parsed.data.title, content: parsed.data.content, priority: parsed.data.priority, status: "active", targetType: "all", targetAudience: "All Users", createdBy: user.id, publishedBy: user.id, publishedAt: new Date() } }));
    await notifyUsers({ userIds: await userIdsForAnnouncement("all", null, null), type: "announcement", title: announcement.title, message: announcement.content, link: "/admin/announcements", sourceType: "announcement", sourceId: announcement.id, dedupeKey: `announcement:${announcement.id}:${announcement.updatedAt.getTime()}`, sendEmail: false, includeConfiguredRecipients: true });
    return NextResponse.json({ item: { id: announcement.id, title: announcement.title, content: announcement.content, status: announcement.status, priority: announcement.priority, targetType: announcement.targetType, created_at: announcement.createdAt.toISOString(), published_at: announcement.publishedAt?.toISOString() ?? null } }, { status: 201 });
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Mobile announcement creation failed.", error);
    return NextResponse.json({ message: "Unable to publish the announcement." }, { status: 503 });
  }
}
