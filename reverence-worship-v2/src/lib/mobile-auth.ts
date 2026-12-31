import "server-only";

import { isUserParent, verifyMobileAccessToken } from "@/lib/auth";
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

export async function getMobileUserPermissions(
  userId: number,
  roles: Array<{ roleId: number; role: { name: string } }>,
) {
  const isSuperAdmin = roles.some(({ role }) => role.name === "super-admin");
  const isParent = await isUserParent(userId);

  if (isSuperAdmin) {
    return { permissions: ["*"] as string[], isParent };
  }

  const roleIds = roles.map(({ roleId }) => roleId);
  const rows = roleIds.length
    ? await withDatabaseRetry(() => prisma.rolePageFeature.findMany({
        where: { roleId: { in: roleIds } },
        select: {
          page: { select: { name: true } },
          feature: { select: { name: true } },
        },
      }))
    : [];

  const permissionSet = new Set(rows.map((row) => `${row.page.name}.${row.feature.name}`));
  if (isParent) permissionSet.add("parent.view");

  return { permissions: Array.from(permissionSet), isParent };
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
      phone: true,
      dateOfBirth: true,
      gender: true,
      maritalStatus: true,
      occupation: true,
      highestEducationLevel: true,
      educationFieldOfStudy: true,
      province: true,
      district: true,
      sector: true,
      cell: true,
      village: true,
      avatarUrl: true,
      roles: {
        select: {
          roleId: true,
          role: { select: { name: true, displayName: true } },
        },
      },
    },
  }));
}

export function mobileUserResponse(
  user: NonNullable<Awaited<ReturnType<typeof getMobileUser>>>,
  access: { permissions: string[]; isParent: boolean } = { permissions: [], isParent: false },
) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    membership_type: user.membershipType,
    phone: user.phone,
    date_of_birth: user.dateOfBirth?.toISOString().slice(0, 10) ?? null,
    gender: user.gender,
    marital_status: user.maritalStatus,
    occupation: user.occupation,
    highest_education_level: user.highestEducationLevel,
    education_field_of_study: user.educationFieldOfStudy,
    province: user.province,
    district: user.district,
    sector: user.sector,
    cell: user.cell,
    village: user.village,
    avatar_url: user.avatarUrl,
    roles: user.roles.map(({ role }) => ({ name: role.name, label: role.displayName })),
    permissions: access.permissions,
    is_parent: access.isParent,
  };
}
