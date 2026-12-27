import { NextResponse } from "next/server";
import { isTransientDatabaseError, withDatabaseRetry } from "@/lib/database-retry";
import { mobileSession } from "@/lib/mobile-auth";
import { prisma } from "@/lib/prisma";

function pageSize(request: Request) {
  return Math.min(Math.max(Number(new URL(request.url).searchParams.get("limit")) || 30, 1), 50);
}

function cursorId(request: Request) {
  const value = Number(new URL(request.url).searchParams.get("cursor"));
  return Number.isInteger(value) && value > 0 ? value : undefined;
}

export async function GET(request: Request) {
  const session = mobileSession(request);
  if (!session) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });
  try {
    const limit = pageSize(request); const cursor = cursorId(request);
    const [user, forms] = await withDatabaseRetry(() => Promise.all([
      prisma.user.findFirst({ where: { id: session.userId, status: "active", sessionVersion: session.sessionVersion }, select: { id: true } }),
      prisma.spiritualForm.findMany({ where: { isActive: true }, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], take: limit + 1, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}), select: { id: true, title: true, description: true, version: true, updatedAt: true } }),
    ]));
    if (!user) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });
    const items = forms.slice(0, limit);
    const submitted = await withDatabaseRetry(() => prisma.formSubmission.findMany({ where: { userId: user.id, deletedAt: null, formId: { in: items.map((form) => form.id) } }, select: { formId: true, submittedAt: true } }));
    const submittedAt = new Map(submitted.map((item) => [item.formId, item.submittedAt.toISOString()]));
    return NextResponse.json({ items: items.map((form) => ({ id: form.id, title: form.title, description: form.description, version: form.version, updated_at: form.updatedAt.toISOString(), submitted_at: submittedAt.get(form.id) ?? null })), next_cursor: forms.length > limit ? items.at(-1)?.id ?? null : null }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { if (!isTransientDatabaseError(error)) console.error("Mobile forms list failed.", error); return NextResponse.json({ message: "Unable to load forms." }, { status: 503 }); }
}
