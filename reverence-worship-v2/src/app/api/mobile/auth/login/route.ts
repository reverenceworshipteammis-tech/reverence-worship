import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createMobileAccessToken } from "@/lib/auth";
import { isTransientDatabaseError, withDatabaseRetry } from "@/lib/database-retry";
import { getMobileUserPermissions, mobileUserResponse } from "@/lib/mobile-auth";
import { prisma } from "@/lib/prisma";

const loginSchema = z.object({
  email: z.email().trim().toLowerCase(),
  password: z.string().min(1, "Password is required."),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "Send a valid JSON request." }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { message: parsed.error.issues[0]?.message ?? "Enter a valid email and password." },
      { status: 400 },
    );
  }

  try {
    const user = await withDatabaseRetry(() => prisma.user.findUnique({
      where: { email: parsed.data.email },
      select: {
        id: true,
        name: true,
        email: true,
        passwordHash: true,
        status: true,
        mustChangePassword: true,
        sessionVersion: true,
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
        roles: { select: { roleId: true, role: { select: { name: true, displayName: true } } } },
      },
    }));

    if (!user?.passwordHash || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) {
      return NextResponse.json({ message: "Invalid email or password." }, { status: 401 });
    }
    if (user.status !== "active") {
      return NextResponse.json({ message: "Your account is not active yet." }, { status: 403 });
    }
    if (user.mustChangePassword) {
      return NextResponse.json(
        { message: "Please change your password on the website before signing in to the mobile app." },
        { status: 403 },
      );
    }

    const access = await getMobileUserPermissions(user.id, user.roles);

    return NextResponse.json(
      {
        access_token: createMobileAccessToken(user.id, user.sessionVersion),
        user: mobileUserResponse(user, access),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Mobile login failed.", error);
    return NextResponse.json(
      { message: "Unable to sign in right now. Please try again shortly." },
      { status: 503 },
    );
  }
}
