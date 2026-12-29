import { NextResponse } from "next/server";
import { z } from "zod";
import { withDatabaseRetry } from "@/lib/database-retry";
import { getContributionOverview, saveAnnualCommitment } from "@/lib/member-contributions";
import { hasPermission } from "@/lib/mobile-access";
import { getMobileUserPermissions, mobileSession } from "@/lib/mobile-auth";
import { prisma } from "@/lib/prisma";
import { hasSuperAdminRole } from "@/lib/system-account-rules";

async function getMember(request: Request) {
  const session = mobileSession(request);
  if (!session) return null;
  const user = await withDatabaseRetry(() => prisma.user.findFirst({
    where: { id: session.userId, status: "active", sessionVersion: session.sessionVersion },
    select: { id: true, roles: { select: { roleId: true, role: { select: { name: true } } } } },
  }));
  if (!user || hasSuperAdminRole(user.roles.map(({ role }) => role.name))) return null;
  const { permissions } = await getMobileUserPermissions(user.id, user.roles);
  if (!hasPermission(permissions, "contributions")) return null;
  return { id: user.id, canCreate: hasPermission(permissions, "contributions", "create") };
}

export async function GET(request: Request) {
  const member = await getMember(request);
  if (!member) return NextResponse.json({ message: "Contribution access required." }, { status: 403 });
  const year = new URL(request.url).searchParams.get("year") ?? undefined;
  const overview = await withDatabaseRetry(() => getContributionOverview(member.id, year, member.canCreate));
  return NextResponse.json({ overview }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const member = await getMember(request);
  if (!member?.canCreate) return NextResponse.json({ message: "Contribution updates are unavailable." }, { status: 403 });
  const input = z.object({ year: z.number().int(), amount: z.string() }).safeParse(await request.json().catch(() => null));
  if (!input.success) return NextResponse.json({ message: "Invalid year or amount." }, { status: 400 });
  const result = await saveAnnualCommitment(member.id, input.data.year, input.data.amount);
  return NextResponse.json(result);
}
