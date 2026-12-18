import { NextResponse } from "next/server";
import { isTransientDatabaseError, withDatabaseRetry } from "@/lib/database-retry";
import { mobileSession } from "@/lib/mobile-auth";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const session = mobileSession(request);
  if (!session) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });
  try {
    const [user, forms] = await withDatabaseRetry(() => Promise.all([
      prisma.user.findFirst({ where: { id: session.userId, status: "active", sessionVersion: session.sessionVersion }, select: { id: true } }),
      prisma.spiritualForm.findMany({ where: { isActive: true }, orderBy: { updatedAt: "desc" }, take: 50, select: { id: true, title: true, description: true, version: true, updatedAt: true, _count: { select: { submissions: true } } } }),
    ]));
    if (!user) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });
    const submitted = await withDatabaseRetry(() => prisma.formSubmission.findMany({ where: { userId: user.id, deletedAt: null }, select: { formId: true, submittedAt: true } }));
    const submittedAt = new Map(submitted.map((item) => [item.formId, item.submittedAt.toISOString()]));
    return NextResponse.json({ items: forms.map((form) => ({ id: form.id, title: form.title, description: form.description, version: form.version, updated_at: form.updatedAt.toISOString(), submitted_at: submittedAt.get(form.id) ?? null })) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { if (!isTransientDatabaseError(error)) console.error("Mobile forms list failed.", error); return NextResponse.json({ message: "Unable to load forms." }, { status: 503 }); }
}
