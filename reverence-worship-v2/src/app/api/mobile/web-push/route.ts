import { NextResponse } from "next/server";
import { z } from "zod";
import { isTransientDatabaseError, withDatabaseRetry } from "@/lib/database-retry";
import { mobileSession } from "@/lib/mobile-auth";
import { prisma } from "@/lib/prisma";

const subscriptionSchema = z.object({
  endpoint: z.url().max(2048),
  keys: z.object({ p256dh: z.string().min(16).max(1024), auth: z.string().min(8).max(1024) }),
});

async function activeUser(request: Request) {
  const session = mobileSession(request);
  if (!session) return null;
  return withDatabaseRetry(() => prisma.user.findFirst({
    where: { id: session.userId, status: "active", sessionVersion: session.sessionVersion },
    select: { id: true },
  }));
}

export async function GET(request: Request) {
  try {
    const user = await activeUser(request);
    if (!user) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });
    const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    return NextResponse.json({ enabled: Boolean(publicKey), public_key: publicKey ?? null }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Web push configuration lookup failed.", error);
    return NextResponse.json({ message: "Unable to prepare notifications." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await activeUser(request);
    if (!user) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });
    const parsed = subscriptionSchema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ message: "Invalid browser notification subscription." }, { status: 400 });
    await withDatabaseRetry(() => prisma.webPushSubscription.upsert({
      where: { endpoint: parsed.data.endpoint },
      create: { userId: user.id, endpoint: parsed.data.endpoint, p256dh: parsed.data.keys.p256dh, auth: parsed.data.keys.auth, userAgent: request.headers.get("user-agent")?.slice(0, 512) },
      update: { userId: user.id, p256dh: parsed.data.keys.p256dh, auth: parsed.data.keys.auth, userAgent: request.headers.get("user-agent")?.slice(0, 512) },
    }));
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Web push subscription failed.", error);
    return NextResponse.json({ message: "Unable to enable notifications." }, { status: 503 });
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await activeUser(request);
    if (!user) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });
    const parsed = z.object({ endpoint: z.url().max(2048) }).safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ message: "Invalid browser notification subscription." }, { status: 400 });
    await withDatabaseRetry(() => prisma.webPushSubscription.deleteMany({ where: { userId: user.id, endpoint: parsed.data.endpoint } }));
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Web push removal failed.", error);
    return NextResponse.json({ message: "Unable to disable notifications." }, { status: 503 });
  }
}
