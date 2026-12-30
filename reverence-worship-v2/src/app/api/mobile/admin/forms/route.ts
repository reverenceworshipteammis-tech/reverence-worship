import { NextResponse } from "next/server";
import { mobileAdminPermission } from "@/lib/mobile-admin";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  const actor = await mobileAdminPermission(request, "intercession", "create-forms");
  if (!actor) return NextResponse.json({ message: "You do not have permission to create forms." }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title) return NextResponse.json({ message: "Form title is required." }, { status: 400 });
  const questions = Array.isArray(body.questions) ? body.questions : [];
  const cleanQuestions = questions.map((question: unknown, index: number) => {
    const item = question && typeof question === "object" ? question as Record<string, unknown> : {};
    const options = Array.isArray(item.options) ? item.options.filter((option): option is string => typeof option === "string") : [];
    const correctAnswers = Array.isArray(item.correctAnswers) ? item.correctAnswers.filter((answer): answer is string => typeof answer === "string" && options.includes(answer)) : [];
    const points = Number.isFinite(Number(item.points)) ? Math.max(0, Number(item.points)) : 1;
    const correctAnswer = typeof item.correctAnswer === "string" ? item.correctAnswer : "";
    return { id: typeof item.id === "string" ? item.id : `question-${index + 1}`, type: typeof item.type === "string" ? item.type : "short_answer", label: typeof item.label === "string" ? item.label : "Untitled question", description: typeof item.description === "string" ? item.description : "", required: Boolean(item.required), options, correctAnswer, correctAnswers, points };
  });
  const form = await prisma.spiritualForm.create({ data: { title, description: typeof body.description === "string" && body.description.trim() ? body.description.trim() : null, questions: cleanQuestions, settings: { is_published: false, limit_one_response: true, release_grade: "never", allow_partial_points: true }, isActive: true, createdBy: actor.id } });
  return NextResponse.json({ ok: true, id: form.id }, { status: 201 });
}

export async function GET(request: Request) {
  const actor = await mobileAdminPermission(request, "intercession", "view");
  if (!actor) return NextResponse.json({ message: "You do not have permission to view forms." }, { status: 403 });
  const forms = await prisma.spiritualForm.findMany({ orderBy: { updatedAt: "desc" }, take: 500, select: { id: true, title: true, description: true, isActive: true, updatedAt: true, _count: { select: { submissions: { where: { deletedAt: null } } } } } });
  return NextResponse.json({ forms: forms.map((form) => ({ id: form.id, title: form.title, description: form.description, isActive: form.isActive, updatedAt: form.updatedAt.toISOString(), submissions: form._count.submissions })), counts: { active: forms.filter((form) => form.isActive).length, archived: forms.filter((form) => !form.isActive).length } });
}

export async function PATCH(request: Request) {
  const actor = await mobileAdminPermission(request, "intercession", "edit-forms");
  if (!actor) return NextResponse.json({ message: "You do not have permission to edit forms." }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  const id = Number(body.id);
  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!Number.isInteger(id) || !title) return NextResponse.json({ message: "Form id and title are required." }, { status: 400 });
  const questions = Array.isArray(body.questions) ? body.questions : [];
  await prisma.spiritualForm.update({ where: { id }, data: { title, description: typeof body.description === "string" && body.description.trim() ? body.description.trim() : null, questions } });
  return NextResponse.json({ ok: true });
}
