import { prisma } from "@/lib/prisma";

export function deletePendingPermission(id: number, userId: number) {
  return prisma.$transaction(async (tx) => {
    const deleted = await tx.permissionRequest.deleteMany({ where: { id, status: "pending" } });
    if (!deleted.count) return false;

    await tx.notification.deleteMany({ where: { sourceType: "permission_request", sourceId: id } });
    await tx.activityLog.create({
      data: {
        userId,
        action: "permission-request.deleted",
        module: "discipline",
        metadata: { permissionRequestId: id },
      },
    });
    return true;
  });
}
