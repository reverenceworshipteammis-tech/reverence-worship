import "server-only";

import { mobileSession } from "@/lib/mobile-auth";
import { withDatabaseRetry } from "@/lib/database-retry";
import { prisma } from "@/lib/prisma";
import { hasSuperAdminRole } from "@/lib/system-account-rules";

export async function mobileAdminPermission(request: Request, page: string, feature: string) {
  const session = mobileSession(request);
  if (!session) return null;
  const user = await withDatabaseRetry(() => prisma.user.findFirst({
    where: { id: session.userId, status: "active", sessionVersion: session.sessionVersion },
    select: { id: true, roles: { select: { roleId: true, role: { select: { name: true } } } } },
  }));
  if (!user) return null;
  if (hasSuperAdminRole(user.roles.map(({ role }) => role.name))) return user;
  const allowed = await withDatabaseRetry(() => prisma.rolePageFeature.findFirst({
    where: { roleId: { in: user.roles.map(({ roleId }) => roleId) }, page: { name: page }, feature: { name: feature } },
    select: { roleId: true },
  }));
  return allowed ? user : null;
}
