import { NextResponse } from "next/server";
import { z } from "zod";
import { isTransientDatabaseError, withDatabaseRetry } from "@/lib/database-retry";
import { mobileSession } from "@/lib/mobile-auth";
import { prisma } from "@/lib/prisma";

const tokenSchema = z.object({ token: z.string().regex(/^(ExpoPushToken|ExponentPushToken)\[[^\]]+\]$/), platform: z.enum(["android", "ios"]) });

async function activeSession(request: Request) {
  const session = mobileSession(request); if (!session) return null;
  return withDatabaseRetry(() => prisma.user.findFirst({ where: { id: session.userId, status: "active", sessionVersion: session.sessionVersion }, select: { id: true } }));
}

export async function POST(request: Request) {
  try {
    const user = await activeSession(request); if (!user) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });
    const parsed = tokenSchema.safeParse(await request.json()); if (!parsed.success) return NextResponse.json({ message: "Invalid notification device." }, { status: 400 });
    await withDatabaseRetry(() => prisma.mobilePushToken.upsert({ where: { token: parsed.data.token }, create: { userId: user.id, ...parsed.data }, update: { userId: user.id, platform: parsed.data.platform } }));
    return NextResponse.json({ ok: true });
  } catch (error) { if (!isTransientDatabaseError(error)) console.error("Mobile push registration failed.", error); return NextResponse.json({ message: "Unable to enable phone notifications." }, { status: 503 }); }
}

export async function DELETE(request: Request) {
  try {
    const user = await activeSession(request); if (!user) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });
    const parsed = z.object({ token: z.string().min(1) }).safeParse(await request.json()); if (!parsed.success) return NextResponse.json({ message: "Invalid notification device." }, { status: 400 });
    await withDatabaseRetry(() => prisma.mobilePushToken.deleteMany({ where: { userId: user.id, token: parsed.data.token } }));
    return NextResponse.json({ ok: true });
  } catch (error) { if (!isTransientDatabaseError(error)) console.error("Mobile push removal failed.", error); return NextResponse.json({ message: "Unable to remove phone notifications." }, { status: 503 }); }
}
