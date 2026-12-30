import { NextResponse } from "next/server";
import { mobileAdminPermission } from "@/lib/mobile-admin";
import { parseIntercessionFormQuestions } from "@/lib/intercession-form-domain";
import {
  buildIntercessionResponseSummaries,
  normalizeIntercessionResponseValue,
} from "@/lib/intercession-response-summary";
import { prisma } from "@/lib/prisma";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await mobileAdminPermission(
    request,
    "intercession",
    "view-submissions",
  );
  if (!actor)
    return NextResponse.json(
      { message: "You do not have permission to view submissions." },
      { status: 403 },
    );
  const id = Number((await context.params).id);
  if (!Number.isInteger(id) || id <= 0)
    return NextResponse.json({ message: "Form not found." }, { status: 404 });
  const form = await prisma.spiritualForm.findUnique({
    where: { id },
    select: {
      questions: true,
      submissions: {
        where: { deletedAt: null },
        select: {
          answers: true,
          respondentName: true,
          score: true,
          submittedAt: true,
        },
      },
    },
  });
  if (!form)
    return NextResponse.json({ message: "Form not found." }, { status: 404 });
  const questions = parseIntercessionFormQuestions(form.questions).map(
    (question, questionIndex) => ({
      questionId: question.id,
      questionIndex,
      label: question.label,
      type: question.type,
      options: question.options,
      rows: question.rows,
      columns: question.columns,
      min: question.min,
      max: question.max,
    }),
  );
  const submissions = form.submissions.map((submission) => {
    const stored =
      submission.answers &&
      typeof submission.answers === "object" &&
      !Array.isArray(submission.answers)
        ? (submission.answers as Record<string, unknown>)
        : {};
    const answerMap =
      stored.__byQuestionId &&
      typeof stored.__byQuestionId === "object" &&
      !Array.isArray(stored.__byQuestionId)
        ? (stored.__byQuestionId as Record<string, unknown>)
        : stored;
    return {
      answers: Object.entries(answerMap).map(([questionId, value]) => ({
        questionId,
        questionIndex: questions.findIndex(
          (question) => question.questionId === questionId,
        ),
        value: normalizeIntercessionResponseValue(value),
      })),
    };
  });
  return NextResponse.json({
    summaries: buildIntercessionResponseSummaries(questions, submissions),
    totalSubmissions: submissions.length,
    records: form.submissions.map((submission) => {
      const stored =
        submission.answers &&
        typeof submission.answers === "object" &&
        !Array.isArray(submission.answers)
          ? (submission.answers as Record<string, unknown>)
          : {};
      const answerMap =
        stored.__byQuestionId &&
        typeof stored.__byQuestionId === "object" &&
        !Array.isArray(stored.__byQuestionId)
          ? (stored.__byQuestionId as Record<string, unknown>)
          : stored;
      return {
        name: submission.respondentName || "Anonymous respondent",
        score: submission.score,
        submittedAt: submission.submittedAt.toISOString(),
        answers: questions.map(
          (question) => answerMap[question.questionId] ?? null,
        ),
      };
    }),
  });
}
