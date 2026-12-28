import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { isTransientDatabaseError, withDatabaseRetry } from "@/lib/database-retry";
import { permissionCapabilities } from "@/lib/mobile-access";
import { getMobileUserPermissions, mobileSession } from "@/lib/mobile-auth";
import { notifyUsers, userIdsWithPermission } from "@/lib/notifications";
import {
  PERMISSION_REQUEST_APPROVED_MESSAGE,
  PERMISSION_REQUEST_SUBMITTED_MESSAGE,
  permissionRequestRejectedMessage,
} from "@/lib/permission-notification-copy";
import { prisma } from "@/lib/prisma";
import { deletePendingPermission } from "@/lib/delete-pending-permission";
import { excludeSuperAdminUserWhere } from "@/lib/system-account-rules";

const requestSchema = z.object({
  user_id: z.number().int().positive().optional(),
  type: z.string().trim().min(1).max(80).default("General"),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().trim().min(1, "User, dates, and reason are required.").max(2000),
});

const patchSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("approve"),
    id: z.number().int().positive(),
  }),
  z.object({
    action: z.literal("reject"),
    id: z.number().int().positive(),
    rejection_reason: z.string().trim().min(1, "A rejection reason is required.").max(2000),
  }),
  requestSchema.extend({
    action: z.literal("update"),
    id: z.number().int().positive(),
  }),
]);

type PermissionRow = {
  id: number;
  userId: number;
  type: string;
  startDate: Date;
  endDate: Date;
  reason: string;
  status: string;
  approvedAt: Date | null;
  rejectionReason: string | null;
  createdAt: Date;
  user: { id: number; name: string; email: string };
  approver: { id: number; name: string } | null;
};

function formatKigaliDate(date: Date) {
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "2-digit",
    year: "numeric",
    timeZone: "Africa/Kigali",
  }).format(date);
}

function dayCount(startDate: Date, endDate: Date) {
  const startMs = Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth(), startDate.getUTCDate());
  const endMs = Date.UTC(endDate.getUTCFullYear(), endDate.getUTCMonth(), endDate.getUTCDate());
  return Math.max(1, Math.round((endMs - startMs) / 86_400_000) + 1);
}

function serializePermission(item: PermissionRow) {
  return {
    id: item.id,
    user_id: item.userId,
    user_name: item.user.name,
    user_email: item.user.email,
    type: item.type,
    start_date: item.startDate.toISOString().slice(0, 10),
    end_date: item.endDate.toISOString().slice(0, 10),
    start_date_label: formatKigaliDate(item.startDate),
    end_date_label: formatKigaliDate(item.endDate),
    day_count: dayCount(item.startDate, item.endDate),
    reason: item.reason,
    status: item.status,
    approved_by_name: item.approver?.name ?? null,
    approved_at: item.approvedAt ? item.approvedAt.toISOString() : null,
    rejection_reason: item.rejectionReason,
    created_at: item.createdAt.toISOString(),
  };
}

const permissionInclude = {
  user: { select: { id: true, name: true, email: true } },
  approver: { select: { id: true, name: true } },
} as const;

async function member(request: Request) {
  const session = mobileSession(request);
  if (!session) return null;
  return withDatabaseRetry(() => prisma.user.findFirst({
    where: { id: session.userId, status: "active", sessionVersion: session.sessionVersion },
    select: {
      id: true,
      allowPermissionRequests: true,
      roles: { select: { roleId: true, role: { select: { name: true } } } },
    },
  }));
}

async function resolveCapabilities(user: NonNullable<Awaited<ReturnType<typeof member>>>) {
  const { permissions } = await getMobileUserPermissions(user.id, user.roles);
  return permissionCapabilities(permissions, user.allowPermissionRequests);
}

export async function GET(request: Request) {
  try {
    const user = await member(request);
    if (!user) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });

    const caps = await resolveCapabilities(user);
    if (!caps.view_own && !caps.view_all) {
      return NextResponse.json(
        { allowed: false, permissions: caps, users: [], items: [] },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    const scope = new URL(request.url).searchParams.get("scope");
    const fetchAll = caps.view_all && scope !== "mine";

    const [items, users] = await withDatabaseRetry(() => Promise.all([
      prisma.permissionRequest.findMany({
        where: fetchAll ? undefined : { userId: user.id },
        orderBy: { createdAt: "desc" },
        include: permissionInclude,
      }),
      caps.approve
        ? prisma.user.findMany({
            where: {
              ...excludeSuperAdminUserWhere(),
              OR: [{ allowPermissionRequests: true }, { allowPermissionRequests: null, status: "active" }],
            },
            orderBy: { name: "asc" },
            select: { id: true, name: true, email: true },
          })
        : Promise.resolve([]),
    ]));

    return NextResponse.json({
      allowed: caps.create,
      permissions: caps,
      users,
      items: items.map(serializePermission),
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
    const caps = await resolveCapabilities(user);
    if (!caps.create) {
      return NextResponse.json({ message: "Permission requests are unavailable for this account." }, { status: 403 });
    }

    const parsed = requestSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ message: "Enter a type, valid dates, and a reason." }, { status: 400 });
    }
    if (parsed.data.end_date < parsed.data.start_date) {
      return NextResponse.json({ message: "The end date cannot be before the start date." }, { status: 400 });
    }

    const targetUserId = caps.approve && parsed.data.user_id ? parsed.data.user_id : user.id;
    const eligibleMember = await withDatabaseRetry(() => prisma.user.findFirst({
      where: {
        id: targetUserId,
        ...excludeSuperAdminUserWhere(),
        OR: [{ allowPermissionRequests: true }, { allowPermissionRequests: null, status: "active" }],
      },
      select: { id: true },
    }));
    if (!eligibleMember) {
      return NextResponse.json({ message: "This member is excluded from permission requests." }, { status: 400 });
    }

    const item = await withDatabaseRetry(() => prisma.permissionRequest.create({
      data: {
        userId: targetUserId,
        type: parsed.data.type,
        startDate: new Date(`${parsed.data.start_date}T00:00:00.000Z`),
        endDate: new Date(`${parsed.data.end_date}T00:00:00.000Z`),
        reason: parsed.data.reason,
        status: "pending",
      },
      include: permissionInclude,
    }));

    await notifyUsers({
      userIds: await userIdsWithPermission("discipline", "approve-permission-requests"),
      type: "permission",
      title: "Permission request submitted",
      message: PERMISSION_REQUEST_SUBMITTED_MESSAGE,
      link: "/admin/discipline?tab=permission&status=pending",
      sourceType: "permission_request",
      sourceId: item.id,
      dedupeKey: `permission:${item.id}:submitted`,
      includeConfiguredRecipients: true,
    });
    await prisma.activityLog.create({
      data: {
        userId: user.id,
        action: "permission-request.created",
        module: "discipline",
        metadata: {
          permissionRequestId: item.id,
          affectedUserId: targetUserId,
          startDate: parsed.data.start_date,
          endDate: parsed.data.end_date,
        },
      },
    });

    revalidatePath("/admin/discipline");
    return NextResponse.json({ ok: true, item: serializePermission(item) }, { status: 201 });
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Mobile permission request failed.", error);
    return NextResponse.json({ message: "Unable to submit your permission request." }, { status: 503 });
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await member(request);
    if (!user) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });
    const caps = await resolveCapabilities(user);

    const rawBody = await request.json().catch(() => null);
    const body = rawBody && typeof rawBody === "object" && !("action" in rawBody)
      ? { ...rawBody, action: "update" as const }
      : rawBody;

    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { message: parsed.error.issues[0]?.message ?? "Enter valid permission request details." },
        { status: 400 },
      );
    }

    if (parsed.data.action === "approve") {
      if (!caps.approve) {
        return NextResponse.json({ message: "You do not have permission to approve requests." }, { status: 403 });
      }
      const id = parsed.data.id;
      const updatedItem = await withDatabaseRetry(() => prisma.$transaction(async (tx) => {
        const updated = await tx.permissionRequest.updateMany({
          where: { id, status: "pending" },
          data: {
            status: "approved",
            approvedBy: user.id,
            approvedAt: new Date(),
            rejectionReason: null,
          },
        });
        if (updated.count !== 1) return null;
        await tx.notification.deleteMany({
          where: { sourceType: "permission_request", sourceId: id, dedupeKey: { startsWith: `permission:${id}:submitted:` } },
        });
        return tx.permissionRequest.findUnique({ where: { id }, include: permissionInclude });
      }));
      if (!updatedItem) {
        return NextResponse.json({ message: "This permission request is no longer pending." }, { status: 409 });
      }

      await notifyUsers({
        userIds: [updatedItem.userId],
        type: "permission",
        title: "Permission request approved",
        message: PERMISSION_REQUEST_APPROVED_MESSAGE,
        link: "/admin/discipline",
        sourceType: "permission_request",
        sourceId: updatedItem.id,
        dedupeKey: `permission:${updatedItem.id}:approved`,
      });
      await prisma.activityLog.create({
        data: {
          userId: user.id,
          action: "permission-request.approved",
          module: "discipline",
          metadata: { permissionRequestId: updatedItem.id, affectedUserId: updatedItem.userId },
        },
      });
      revalidatePath("/admin/discipline");
      return NextResponse.json({ ok: true, item: serializePermission(updatedItem) });
    }

    if (parsed.data.action === "reject") {
      if (!caps.approve) {
        return NextResponse.json({ message: "You do not have permission to reject requests." }, { status: 403 });
      }
      const { id, rejection_reason: rejectionReason } = parsed.data;
      const updatedItem = await withDatabaseRetry(() => prisma.$transaction(async (tx) => {
        const updated = await tx.permissionRequest.updateMany({
          where: { id, status: "pending" },
          data: {
            status: "rejected",
            approvedBy: user.id,
            approvedAt: new Date(),
            rejectionReason,
          },
        });
        if (updated.count !== 1) return null;
        await tx.notification.deleteMany({
          where: { sourceType: "permission_request", sourceId: id, dedupeKey: { startsWith: `permission:${id}:submitted:` } },
        });
        return tx.permissionRequest.findUnique({ where: { id }, include: permissionInclude });
      }));
      if (!updatedItem) {
        return NextResponse.json({ message: "This permission request is no longer pending." }, { status: 409 });
      }

      await notifyUsers({
        userIds: [updatedItem.userId],
        type: "permission",
        title: "Permission request rejected",
        message: permissionRequestRejectedMessage(rejectionReason),
        link: "/admin/discipline",
        sourceType: "permission_request",
        sourceId: id,
        dedupeKey: `permission:${id}:rejected`,
      });
      await prisma.activityLog.create({
        data: {
          userId: user.id,
          action: "permission-request.rejected",
          module: "discipline",
          metadata: { permissionRequestId: id, affectedUserId: updatedItem.userId, reason: rejectionReason },
        },
      });
      revalidatePath("/admin/discipline");
      return NextResponse.json({ ok: true, item: serializePermission(updatedItem) });
    }

    const updateData = parsed.data;
    if (!caps.create) {
      return NextResponse.json({ message: "Permission requests are unavailable for this account." }, { status: 403 });
    }
    if (updateData.end_date < updateData.start_date) {
      return NextResponse.json({ message: "The end date cannot be before the start date." }, { status: 400 });
    }

    const existing = await withDatabaseRetry(() => prisma.permissionRequest.findFirst({
      where: {
        id: updateData.id,
        ...(caps.approve ? {} : { userId: user.id }),
      },
      select: { id: true, userId: true, status: true },
    }));
    if (!existing) {
      return NextResponse.json({ message: "Only your own pending request can be edited." }, { status: 403 });
    }

    if (existing.status !== "pending") {
      return NextResponse.json({ message: "Only pending requests can be edited." }, { status: 409 });
    }
    const targetUserId = caps.approve && updateData.user_id ? updateData.user_id : existing.userId;
    if (targetUserId !== existing.userId) {
      const eligibleMember = await withDatabaseRetry(() => prisma.user.findFirst({
        where: {
          id: targetUserId,
          ...excludeSuperAdminUserWhere(),
          OR: [{ allowPermissionRequests: true }, { allowPermissionRequests: null, status: "active" }],
        },
        select: { id: true },
      }));
      if (!eligibleMember) {
        return NextResponse.json({ message: "This member is excluded from permission requests." }, { status: 400 });
      }
    }

    const [updatedItem] = await withDatabaseRetry(() => prisma.permissionRequest.updateManyAndReturn({
      where: { id: existing.id, userId: existing.userId, status: "pending" },
      data: {
        userId: targetUserId,
        type: updateData.type,
        startDate: new Date(`${updateData.start_date}T00:00:00.000Z`),
        endDate: new Date(`${updateData.end_date}T00:00:00.000Z`),
        reason: updateData.reason,
      },
      include: permissionInclude,
    }));
    if (!updatedItem) {
      return NextResponse.json({ message: "This request has changed. Refresh the list before editing." }, { status: 409 });
    }

    await prisma.activityLog.create({
      data: {
        userId: user.id,
        action: "permission-request.updated",
        module: "discipline",
        metadata: {
          permissionRequestId: updatedItem.id,
          affectedUserId: targetUserId,
          startDate: updateData.start_date,
          endDate: updateData.end_date,
        },
      },
    });
    revalidatePath("/admin/discipline");
    return NextResponse.json({ ok: true, item: serializePermission(updatedItem) });
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Mobile permission update failed.", error);
    return NextResponse.json({ message: "Unable to update your permission request." }, { status: 503 });
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await member(request);
    if (!user) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });
    const caps = await resolveCapabilities(user);
    if (!caps.delete) {
      return NextResponse.json({ message: "You do not have permission to delete requests." }, { status: 403 });
    }

    const queryId = new URL(request.url).searchParams.get("id");
    const body = queryId ? { id: Number(queryId) } : await request.json().catch(() => null);
    const parsed = z.object({ id: z.number().int().positive() }).safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ message: "Choose a valid permission request." }, { status: 400 });
    }

    const existing = await withDatabaseRetry(() => prisma.permissionRequest.findUnique({
      where: { id: parsed.data.id },
      select: { id: true },
    }));
    if (!existing) {
      return NextResponse.json({ message: "Permission request was not found." }, { status: 404 });
    }

    const deleted = await withDatabaseRetry(() => deletePendingPermission(existing.id, user.id));
    if (!deleted) {
      return NextResponse.json({ message: "Only pending permission requests can be deleted." }, { status: 409 });
    }
    revalidatePath("/admin/discipline");
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Mobile permission delete failed.", error);
    return NextResponse.json({ message: "Unable to delete the permission request." }, { status: 503 });
  }
}
