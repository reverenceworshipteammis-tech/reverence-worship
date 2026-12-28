import { NextResponse } from "next/server";
import { isTransientDatabaseError, withDatabaseRetry } from "@/lib/database-retry";
import {
  formatIntercessionMarks,
  intercessionFormAvailability,
  intercessionFormIsPublished,
  parseIntercessionFormQuestions,
  parseIntercessionFormSettings,
} from "@/lib/intercession-form-domain";
import { memberCanViewScore, memberResultLabel, memberResultState } from "@/lib/intercession-result-rules";
import { intercessionRichTextToPlainText } from "@/lib/intercession-rich-text";
import { hasPermission } from "@/lib/mobile-access";
import { getMobileUserPermissions, mobileSession } from "@/lib/mobile-auth";
import { prisma } from "@/lib/prisma";

function asObject(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function formatDateTime(date: Date) {
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Africa/Kigali",
  }).format(date);
}

export async function GET(request: Request) {
  const session = mobileSession(request);
  if (!session) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });

  try {
    const user = await withDatabaseRetry(() => prisma.user.findFirst({
      where: { id: session.userId, status: "active", sessionVersion: session.sessionVersion },
      select: { id: true, roles: { select: { roleId: true, role: { select: { name: true } } } } },
    }));
    if (!user) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });

    const { permissions } = await getMobileUserPermissions(user.id, user.roles);
    const canSubmitForms = hasPermission(permissions, "intercession", "submit-forms");

    const [forms, mySubmissions] = await withDatabaseRetry(() => Promise.all([
      canSubmitForms
        ? prisma.spiritualForm.findMany({
            where: { isActive: true },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            select: {
              id: true,
              title: true,
              description: true,
              questions: true,
              settings: true,
              isActive: true,
              version: true,
              updatedAt: true,
              _count: { select: { submissions: { where: { deletedAt: null } } } },
            },
          })
        : Promise.resolve([]),
      prisma.formSubmission.findMany({
        where: { userId: user.id, deletedAt: null },
        orderBy: { submittedAt: "desc" },
        select: {
          id: true,
          formId: true,
          submittedAt: true,
          score: true,
          isReleased: true,
          manualGrades: true,
          form: { select: { title: true, description: true, questions: true, settings: true } },
        },
      }),
    ]));

    const submittedByForm = new Map<number, string>();
    for (const submission of mySubmissions) {
      if (!submittedByForm.has(submission.formId)) {
        submittedByForm.set(submission.formId, submission.submittedAt.toISOString());
      }
    }

    const availableForms = forms.flatMap((form) => {
      const settings = asObject(form.settings);
      const parsedSettings = parseIntercessionFormSettings(form.settings);
      if (!intercessionFormIsPublished(parsedSettings) || !form.isActive) return [];

      const questions = parseIntercessionFormQuestions(form.questions);
      const availabilityMessage = intercessionFormAvailability(parsedSettings, form.isActive, form._count.submissions);
      const submittedAt = submittedByForm.get(form.id) ?? null;
      const hasSubmitted = submittedAt !== null;
      const status = hasSubmitted ? "completed" : availabilityMessage ? "unavailable" : "available";
      const statusLabel = hasSubmitted ? "Completed" : availabilityMessage ? "Unavailable" : "Available";

      return [{
        id: form.id,
        title: intercessionRichTextToPlainText(form.title),
        description: form.description ? intercessionRichTextToPlainText(form.description) : null,
        question_count: questions.filter((q) => !["title_section", "section_break"].includes(q.type)).length,
        limit_one_response: settings.limit_one_response !== false,
        is_quiz: Boolean(settings.is_quiz),
        submission_opens_at: parsedSettings.submission_opens_at ?? null,
        submission_deadline: parsedSettings.submission_deadline ?? null,
        availability_message: availabilityMessage,
        has_submitted: hasSubmitted,
        submitted_at: submittedAt,
        status,
        status_label: statusLabel,
        version: form.version,
        updated_at: form.updatedAt.toISOString(),
      }];
    });

    const myResults = mySubmissions.map((submission) => {
      const questions = parseIntercessionFormQuestions(submission.form.questions);
      const settings = asObject(submission.form.settings);
      const resultInput = {
        isQuiz: Boolean(settings.is_quiz),
        releaseGrade: String(settings.release_grade ?? "never"),
        score: submission.score,
        isReleased: submission.isReleased,
      };
      const resultState = memberResultState(resultInput);
      const canViewScore = memberCanViewScore(resultInput);
      const grades = Array.isArray(submission.manualGrades) ? submission.manualGrades.map(asObject) : [];
      const totalPoints = grades.reduce(
        (sum, grade) => sum + (Number.isFinite(Number(grade.points)) ? Math.max(0, Number(grade.points)) : 0),
        0,
      );
      const earnedPoints = grades.reduce(
        (sum, grade) => sum + (Number.isFinite(Number(grade.earnedPoints)) ? Math.max(0, Number(grade.earnedPoints)) : 0),
        0,
      );
      const resultStatus = memberResultLabel(resultState);
      const hasMarks = canViewScore && submission.score !== null && totalPoints > 0;

      return {
        id: submission.id,
        form_id: submission.formId,
        form_title: intercessionRichTextToPlainText(submission.form.title),
        form_description: submission.form.description
          ? intercessionRichTextToPlainText(submission.form.description)
          : null,
        question_count: questions.filter((q) => !["title_section", "section_break"].includes(q.type)).length,
        submitted_at: formatDateTime(submission.submittedAt),
        score: canViewScore ? submission.score : null,
        earned_points: hasMarks ? earnedPoints : null,
        total_points: hasMarks ? totalPoints : null,
        result_status: resultStatus,
        status_label: hasMarks
          ? `${formatIntercessionMarks(earnedPoints)} / ${formatIntercessionMarks(totalPoints)}`
          : resultStatus,
      };
    });

    return NextResponse.json(
      { items: availableForms, my_results: myResults, next_cursor: null },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Mobile forms list failed.", error);
    return NextResponse.json({ message: "Unable to load forms." }, { status: 503 });
  }
}
