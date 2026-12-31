import { NextResponse } from "next/server";
import { z } from "zod";
import {
  isTransientDatabaseError,
  withDatabaseRetry,
} from "@/lib/database-retry";
import { mobileSession } from "@/lib/mobile-auth";
import { notifyUsers } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import {
  attachmentImageType,
  attachmentLimit,
} from "@/app/admin/community/attachment";

const messageBody = z.string().trim().max(4000);
const postSchema = z.object({
  body: messageBody,
  reply_to_id: z.number().int().positive().optional(),
});
const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("react"),
    post_id: z.number().int().positive(),
    kind: z.string().trim().min(1).max(24),
  }),
  z.object({
    action: z.literal("edit"),
    post_id: z.number().int().positive(),
    body: messageBody,
  }),
  z.object({
    action: z.literal("delete"),
    post_id: z.number().int().positive(),
  }),
  z.object({ action: z.literal("pin"), post_id: z.number().int().positive() }),
  z.object({ action: z.literal("unpin") }),
]);
const pageSize = (request: Request) =>
  Math.min(
    Math.max(Number(new URL(request.url).searchParams.get("limit")) || 30, 1),
    50,
  );
const cursorId = (request: Request) => {
  const value = Number(new URL(request.url).searchParams.get("cursor"));
  return Number.isInteger(value) && value > 0 ? value : undefined;
};

async function communityUser(request: Request) {
  const session = mobileSession(request);
  if (!session) return null;
  const user = await withDatabaseRetry(() =>
    prisma.user.findFirst({
      where: {
        id: session.userId,
        status: "active",
        sessionVersion: session.sessionVersion,
      },
      select: {
        id: true,
        roles: { select: { role: { select: { name: true } } } },
        communityMembership: { select: { access: true } },
      },
    }),
  );
  if (!user || user.communityMembership?.access === "removed") return null;
  const [posting, reactions] = await withDatabaseRetry(() =>
    prisma.systemSetting.findMany({
      where: {
        key: {
          in: ["community_admin_only_posting", "community_reactions_disabled"],
        },
      },
      select: { key: true, value: true },
    }),
  );
  const admin = user.roles.some(
    ({ role }) => role.name === "admin" || role.name === "super-admin",
  );
  const muted = user.communityMembership?.access === "muted";
  return {
    ...user,
    admin,
    canWrite: !muted && (admin || posting?.value !== true),
    canReact: !muted && reactions?.value !== true,
  };
}

function pinnedId(value: unknown) {
  if (typeof value === "number" && Number.isInteger(value)) return value;
  if (typeof value === "string" && /^\d+$/.test(value)) return Number(value);
  return null;
}

function serializePost(
  item: {
    id: number;
    body: string;
    authorId: number | null;
    createdAt: Date;
    editedAt: Date | null;
    author: { name: string } | null;
    replyTo: {
      id: number;
      body: string;
      author: { name: string } | null;
    } | null;
    reactions: { userId: number; kind: string }[];
    _count: { comments: number };
    attachment?: { name: string; imageType: string | null } | null;
  },
  currentUserId: number,
) {
  const reactionCounts = item.reactions.reduce<Record<string, number>>(
    (counts, reaction) => {
      counts[reaction.kind] = (counts[reaction.kind] ?? 0) + 1;
      return counts;
    },
    {},
  );
  return {
    id: item.id,
    body: item.body,
    author_id: item.authorId,
    author: item.author?.name ?? "Community member",
    created_at: item.createdAt.toISOString(),
    edited: Boolean(item.editedAt),
    comments: item._count.comments,
    reactions: item.reactions.length,
    reaction_counts: reactionCounts,
    my_reaction:
      item.reactions.find((reaction) => reaction.userId === currentUserId)
        ?.kind ?? null,
    attachment: item.attachment
      ? { name: item.attachment.name, image_type: item.attachment.imageType }
      : null,
    reply_to: item.replyTo
      ? {
          id: item.replyTo.id,
          body: item.replyTo.body,
          author: item.replyTo.author?.name ?? "Community member",
        }
      : null,
  };
}

const postSelect = {
  id: true,
  body: true,
  authorId: true,
  createdAt: true,
  editedAt: true,
  author: { select: { name: true } },
  replyTo: {
    select: { id: true, body: true, author: { select: { name: true } } },
  },
  reactions: { select: { userId: true, kind: true } },
  attachment: { select: { name: true, imageType: true } },
  _count: { select: { comments: true } },
} as const;

export async function GET(request: Request) {
  try {
    const user = await communityUser(request);
    if (!user)
      return NextResponse.json(
        { message: "Community Chat is unavailable for this account." },
        { status: 403 },
      );
    const search = new URL(request.url).searchParams.get("q")?.trim();
    const limit = pageSize(request);
    const cursor = cursorId(request);
    const requestedPostId = Number(
      new URL(request.url).searchParams.get("message_id"),
    );
    const targetPostId =
      Number.isSafeInteger(requestedPostId) && requestedPostId > 0
        ? requestedPostId
        : undefined;
    const { items, pinned, nextCursor } = await withDatabaseRetry(async () => {
      const [setting, target] = await Promise.all([
        prisma.systemSetting.findUnique({
          where: { key: "community_pinned_message" },
          select: { value: true },
        }),
        targetPostId
          ? prisma.communityPost.findFirst({
              where: { id: targetPostId, deletedAt: null },
              select: postSelect,
            })
          : Promise.resolve(null),
      ]);
      const pinned = setting
        ? await prisma.communityPost.findFirst({
            where: { id: pinnedId(setting.value) ?? -1, deletedAt: null },
            select: postSelect,
          })
        : null;

      if (target) {
        const newerLimit = Math.floor((limit - 1) / 2);
        const olderLimit = limit - newerLimit - 1;
        const [newer, older] = await Promise.all([
          newerLimit
            ? prisma.communityPost.findMany({
                where: {
                  deletedAt: null,
                  OR: [
                    { createdAt: { gt: target.createdAt } },
                    {
                      createdAt: target.createdAt,
                      id: { gt: target.id },
                    },
                  ],
                },
                orderBy: [{ createdAt: "desc" }, { id: "desc" }],
                take: newerLimit,
                select: postSelect,
              })
            : Promise.resolve([]),
          prisma.communityPost.findMany({
            where: {
              deletedAt: null,
              OR: [
                { createdAt: { lt: target.createdAt } },
                {
                  createdAt: target.createdAt,
                  id: { lt: target.id },
                },
              ],
            },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: olderLimit + 1,
            select: postSelect,
          }),
        ]);
        const olderPage = older.slice(0, olderLimit);
        return {
          items: [...newer, target, ...olderPage],
          pinned,
          nextCursor:
            older.length > olderLimit
              ? olderPage.at(-1)?.id ?? target.id
              : null,
        };
      }

      const where = {
        deletedAt: null,
        ...(search
          ? { body: { contains: search, mode: "insensitive" as const } }
          : {}),
      };
      const results = await prisma.communityPost.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        select: postSelect,
      });
      const items = results.slice(0, limit);
      return {
        items,
        pinned,
        nextCursor: results.length > limit ? items.at(-1)?.id ?? null : null,
      };
    });
    return NextResponse.json(
      {
        current_user_id: user.id,
        can_write: user.canWrite,
        can_react: user.canReact,
        pinned: pinned ? serializePost(pinned, user.id) : null,
        items: items.map((item) => serializePost(item, user.id)),
        next_cursor: nextCursor,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (!isTransientDatabaseError(error))
      console.error("Mobile community read failed.", error);
    return NextResponse.json(
      { message: "Unable to load Community Chat." },
      { status: 503 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const user = await communityUser(request);
    if (!user?.canWrite)
      return NextResponse.json(
        { message: "Your Community Chat access is read-only." },
        { status: 403 },
      );
    const contentType = request.headers.get("content-type") ?? "";
    let body = "";
    let replyToId: number | undefined;
    let file: File | null = null;
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      body = String(form.get("body") ?? "");
      const reply = Number(form.get("reply_to_id"));
      replyToId = Number.isInteger(reply) && reply > 0 ? reply : undefined;
      const upload = form.get("attachment");
      file = upload instanceof File ? upload : null;
      if (file && (!file.size || file.size > attachmentLimit))
        return NextResponse.json(
          { message: "Choose an image between 1 byte and 4 MB." },
          { status: 400 },
        );
      if (
        file &&
        !attachmentImageType(new Uint8Array(await file.arrayBuffer()))
      )
        return NextResponse.json(
          { message: "Only PNG, JPEG, GIF, and WebP images are supported." },
          { status: 400 },
        );
    } else {
      const parsed = postSchema.safeParse(await request.json());
      if (!parsed.success)
        return NextResponse.json(
          { message: "Enter a message up to 4,000 characters." },
          { status: 400 },
        );
      body = parsed.data.body;
      replyToId = parsed.data.reply_to_id;
    }
    if (!body.trim() && !file)
      return NextResponse.json(
        { message: "Enter a message or choose an image." },
        { status: 400 },
      );
    if (body.length > 4000)
      return NextResponse.json(
        { message: "Messages can be up to 4,000 characters." },
        { status: 400 },
      );
    if (replyToId) {
      const parent = await withDatabaseRetry(() =>
        prisma.communityPost.findFirst({
          where: { id: replyToId, deletedAt: null },
          select: { id: true },
        }),
      );
      if (!parent)
        return NextResponse.json(
          { message: "That message is no longer available." },
          { status: 404 },
        );
    }
    const content = file ? new Uint8Array(await file.arrayBuffer()) : null;
    const item = await withDatabaseRetry(() =>
      prisma.communityPost.create({
        data: {
          authorId: user.id,
          body: body.trim(),
          replyToId,
          attachment:
            file && content
              ? {
                  create: {
                    name:
                      file.name.slice(0, 180).replaceAll("\0", "") || "Image",
                    imageType: attachmentImageType(content),
                    content,
                  },
                }
              : undefined,
        },
        select: postSelect,
      }),
    );
    const recipients = await withDatabaseRetry(() =>
      prisma.user.findMany({
        where: {
          id: { not: user.id },
          status: "active",
          communityMembership: null,
        },
        select: { id: true },
      }),
    );
    try {
      await notifyUsers({
        userIds: recipients.map((recipient) => recipient.id),
        type: "announcement",
        title: "Reverence.chat",
        message: `${item.author?.name ?? "A community member"}: ${item.body || "Shared an image."}`,
        link: "/admin/community",
        mobilePushLink: `/app?feature=community&messageId=${item.id}`,
        sourceType: "community_post",
        sourceId: item.id,
        sendEmail: false,
      });
    } catch (error) {
      console.error("Community push notification failed.", error);
    }
    return NextResponse.json(
      { item: serializePost(item, user.id) },
      { status: 201 },
    );
  } catch (error) {
    if (!isTransientDatabaseError(error))
      console.error("Mobile community post failed.", error);
    return NextResponse.json(
      { message: "Unable to send your message." },
      { status: 503 },
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await communityUser(request);
    if (!user)
      return NextResponse.json(
        { message: "Community Chat is unavailable for this account." },
        { status: 403 },
      );
    const parsed = actionSchema.safeParse(await request.json());
    if (!parsed.success)
      return NextResponse.json(
        { message: "Invalid message action." },
        { status: 400 },
      );
    const action = parsed.data;
    if (action.action === "unpin") {
      if (!user.admin)
        return NextResponse.json(
          { message: "Only administrators can unpin messages." },
          { status: 403 },
        );
      await withDatabaseRetry(() =>
        prisma.systemSetting.deleteMany({
          where: { key: "community_pinned_message" },
        }),
      );
      return NextResponse.json({ ok: true });
    }
    const item = await withDatabaseRetry(() =>
      prisma.communityPost.findFirst({
        where: { id: action.post_id, deletedAt: null },
        select: { id: true, authorId: true },
      }),
    );
    if (!item)
      return NextResponse.json(
        { message: "That message is no longer available." },
        { status: 404 },
      );
    if (action.action === "react") {
      if (!user.canReact)
        return NextResponse.json(
          { message: "Reactions are unavailable for your account." },
          { status: 403 },
        );
      const existing = await withDatabaseRetry(() =>
        prisma.communityReaction.findUnique({
          where: { postId_userId: { postId: item.id, userId: user.id } },
          select: { kind: true },
        }),
      );
      if (existing?.kind === action.kind)
        await withDatabaseRetry(() =>
          prisma.communityReaction.delete({
            where: { postId_userId: { postId: item.id, userId: user.id } },
          }),
        );
      else
        await withDatabaseRetry(() =>
          prisma.communityReaction.upsert({
            where: { postId_userId: { postId: item.id, userId: user.id } },
            create: { postId: item.id, userId: user.id, kind: action.kind },
            update: { kind: action.kind },
          }),
        );
      return NextResponse.json({ ok: true });
    }
    if (action.action === "pin") {
      if (!user.admin)
        return NextResponse.json(
          { message: "Only administrators can pin messages." },
          { status: 403 },
        );
      await withDatabaseRetry(() =>
        prisma.systemSetting.upsert({
          where: { key: "community_pinned_message" },
          create: {
            key: "community_pinned_message",
            value: item.id,
            group: "community",
          },
          update: { value: item.id },
        }),
      );
      return NextResponse.json({ ok: true });
    }
    if (item.authorId !== user.id && !user.admin)
      return NextResponse.json(
        { message: "You can only change your own messages." },
        { status: 403 },
      );
    if (action.action === "edit") {
      if (!user.canWrite)
        return NextResponse.json(
          { message: "Your Community Chat access is read-only." },
          { status: 403 },
        );
      await withDatabaseRetry(() =>
        prisma.communityPost.update({
          where: { id: item.id },
          data: { body: action.body, editedAt: new Date() },
        }),
      );
    }
    if (action.action === "delete")
      await withDatabaseRetry(() =>
        prisma.communityPost.update({
          where: { id: item.id },
          data: { deletedAt: new Date() },
        }),
      );
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (!isTransientDatabaseError(error))
      console.error("Mobile community action failed.", error);
    return NextResponse.json(
      { message: "Unable to update this message." },
      { status: 503 },
    );
  }
}
