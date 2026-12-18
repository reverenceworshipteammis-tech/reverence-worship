import { NextResponse } from "next/server";
import { z } from "zod";
import { isTransientDatabaseError, withDatabaseRetry } from "@/lib/database-retry";
import { mobileSession } from "@/lib/mobile-auth";
import { prisma } from "@/lib/prisma";

const postSchema = z.object({ body: z.string().trim().min(1).max(4000) });

async function communityUser(request: Request) {
  const session = mobileSession(request); if (!session) return null;
  const user = await withDatabaseRetry(() => prisma.user.findFirst({ where: { id: session.userId, status: "active", sessionVersion: session.sessionVersion }, select: { id: true, roles: { select: { role: { select: { name: true } } } }, communityMembership: { select: { access: true } } } }));
  if (!user || user.communityMembership?.access === "removed") return null;
  const setting = await withDatabaseRetry(() => prisma.systemSetting.findUnique({ where: { key: "community_admin_only_posting" }, select: { value: true } }));
  const admin = user.roles.some(({ role }) => role.name === "admin" || role.name === "super-admin");
  return { ...user, canWrite: user.communityMembership?.access !== "muted" && (admin || setting?.value !== true) };
}

export async function GET(request: Request) {
  try {
    const user = await communityUser(request); if (!user) return NextResponse.json({ message: "Community Chat is unavailable for this account." }, { status: 403 });
    const items = await withDatabaseRetry(() => prisma.communityPost.findMany({ where: { deletedAt: null }, orderBy: { createdAt: "desc" }, take: 50, select: { id: true, body: true, createdAt: true, editedAt: true, author: { select: { name: true } }, _count: { select: { comments: true, reactions: true } } } }));
    return NextResponse.json({ can_write: user.canWrite, items: items.map((item) => ({ id: item.id, body: item.body, author: item.author?.name ?? "Community member", created_at: item.createdAt.toISOString(), edited: Boolean(item.editedAt), comments: item._count.comments, reactions: item._count.reactions })) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { if (!isTransientDatabaseError(error)) console.error("Mobile community read failed.", error); return NextResponse.json({ message: "Unable to load Community Chat." }, { status: 503 }); }
}

export async function POST(request: Request) {
  try {
    const user = await communityUser(request); if (!user?.canWrite) return NextResponse.json({ message: "Your Community Chat access is read-only." }, { status: 403 });
    const parsed = postSchema.safeParse(await request.json()); if (!parsed.success) return NextResponse.json({ message: "Enter a message up to 4,000 characters." }, { status: 400 });
    const item = await withDatabaseRetry(() => prisma.communityPost.create({ data: { authorId: user.id, body: parsed.data.body }, include: { author: { select: { name: true } }, _count: { select: { comments: true, reactions: true } } } }));
    return NextResponse.json({ item: { id: item.id, body: item.body, author: item.author?.name ?? "Community member", created_at: item.createdAt.toISOString(), edited: false, comments: item._count.comments, reactions: item._count.reactions } }, { status: 201 });
  } catch (error) { if (!isTransientDatabaseError(error)) console.error("Mobile community post failed.", error); return NextResponse.json({ message: "Unable to send your message." }, { status: 503 }); }
}
