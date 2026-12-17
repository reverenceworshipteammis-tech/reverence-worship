import { NextResponse } from "next/server";
import { isTransientDatabaseError, withDatabaseRetry } from "@/lib/database-retry";
import { mobileSession } from "@/lib/mobile-auth";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const session = mobileSession(request);
  if (!session) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });

  try {
    const user = await withDatabaseRetry(() => prisma.user.findFirst({
      where: {
        id: session.userId,
        status: "active",
        sessionVersion: session.sessionVersion,
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        dateOfBirth: true,
        province: true,
        district: true,
        sector: true,
        cell: true,
        village: true,
        gender: true,
        maritalStatus: true,
        membershipType: true,
        occupation: true,
        ministryRole: true,
        avatarUrl: true,
        isSinger: true,
        voicePart: true,
        singerLevel: true,
        roles: { select: { role: { select: { name: true, displayName: true } } } },
      },
    }));

    if (!user) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });

    return NextResponse.json({
      account: {
        ...user,
        dateOfBirth: user.dateOfBirth?.toISOString().slice(0, 10) ?? null,
        roles: user.roles.map(({ role }) => ({ name: role.name, label: role.displayName })),
      },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Mobile account lookup failed.", error);
    return NextResponse.json(
      { message: "Unable to load your account right now. Please try again shortly." },
      { status: 503 },
    );
  }
}
