import "server-only";

import { verifyMobileAccessToken } from "@/lib/auth";
import { withDatabaseRetry } from "@/lib/database-retry";
import { prisma } from "@/lib/prisma";

export function mobileAccessToken(request: Request) {
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) return null;

  return authorization.slice("Bearer ".length).trim() || null;
}

export function mobileSession(request: Request) {
  const token = mobileAccessToken(request);
  if (!token) return null;

  return verifyMobileAccessToken(token);
}

export async function getMobileUser(request: Request) {
  const payload = mobileSession(request);
  if (!payload) return null;

  return withDatabaseRetry(() => prisma.user.findFirst({
    where: {
      id: payload.userId,
      status: "active",
      sessionVersion: payload.sessionVersion,
    },
    select: {
      id: true,
      name: true,
      email: true,
      membershipType: true,
      roles: {
        select: {
          role: { select: { name: true, displayName: true } },
        },
      },
    },
  }));
}

export function mobileUserResponse(user: NonNullable<Awaited<ReturnType<typeof getMobileUser>>>) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    membership_type: user.membershipType,
    roles: user.roles.map(({ role }) => ({ name: role.name, label: role.displayName })),
  };
}
