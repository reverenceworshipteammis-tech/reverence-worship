import { NextResponse } from "next/server";
import { isTransientDatabaseError, withDatabaseRetry } from "@/lib/database-retry";
import {
  formatIntercessionMarks,
  intercessionPartialCreditWasDeducted,
  parseIntercessionFormQuestions,
  parseIntercessionFormSettings,
} from "@/lib/intercession-form-domain";
import { parseQuestionImages, type IntercessionQuestionImage } from "@/lib/intercession-question-images";
import { intercessionAnswerForQuestion, intercessionAnswerText, intercessionQuizComment } from "@/lib/intercession-response-data";
import { memberCanViewScore, memberResultLabel, memberResultState } from "@/lib/intercession-result-rules";
import { intercessionRichTextToPlainText } from "@/lib/intercession-rich-text";
import { commitmentProfileDisplay, parseCommitmentChanges, type CommitmentSnapshot } from "@/lib/membership-commitment";
import { mobileSession } from "@/lib/mobile-auth";
import { prisma } from "@/lib/prisma";

type RawQuestion = {
  index: number;
  type: string;
  label: string;
  description: string;
  rows: string[];
  correctAnswer: string;
  correctAnswers: string[] | Record<string, string | string[]>;
  images: IntercessionQuestionImage[];
};

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function parseQuestions(value: unknown): RawQuestion[] {
  if (!Array.isArray(value)) return [];

  return value
    .map((entry, index) => {
      const question = asObject(entry);
      return {
        index,
        type: String(question.type ?? "short_answer"),
        label: String(question.label ?? question.text ?? `Question ${index + 1}`),
        description: typeof question.description === "string" ? question.description : "",
        rows: asStringArray(question.rows),
        correctAnswer: typeof question.correctAnswer === "string" ? question.correctAnswer : "",
        correctAnswers: Array.isArray(question.correctAnswers)
          ? asStringArray(question.correctAnswers)
          : Object.fromEntries(
              Object.entries(asObject(question.correctAnswers)).map(([key, answer]) => [
                key,
                Array.isArray(answer) ? asStringArray(answer) : typeof answer === "string" ? answer : "",
              ]),
            ),
        images: parseQuestionImages(question.images),
      };
    })
    .filter((question) => question.type !== "title_section" && question.type !== "section_break");
}

function correctAnswerText(question: RawQuestion) {
  if (question.type === "checkboxes" && Array.isArray(question.correctAnswers)) return question.correctAnswers.join(", ");
  if (!["multiple_choice_grid", "checkbox_grid"].includes(question.type)) return question.correctAnswer;
  const gridAnswers = Object.entries(question.correctAnswers).map(([key, answer], index) => {
    const rowIndex = Number(key.match(/_(\d+)$/)?.[1] ?? index);
    const rowLabel = question.rows[rowIndex] ?? `Row ${rowIndex + 1}`;
    const answerText = Array.isArray(answer) ? answer.join(", ") : answer;
    return `${rowLabel}: ${answerText}`;
  });
  return gridAnswers.length ? gridAnswers.join("\n") : question.correctAnswer;
}

function answerText(value: unknown, rows: string[]) {
  if (Array.isArray(value)) {
    const answers = value.map(String).filter(Boolean);
    return answers.length ? answers.join(", ") : "No answer submitted.";
  }

  if (value && typeof value === "object") {
    const lines = Object.entries(value as Record<string, unknown>).map(([key, rowAnswer], index) => {
      const rowIndex = Number(key.match(/_(\d+)$/)?.[1] ?? index);
      const label = rows[rowIndex] ?? `Row ${rowIndex + 1}`;
      const formatted = Array.isArray(rowAnswer)
        ? rowAnswer.map(String).filter(Boolean).join(", ")
        : String(rowAnswer ?? "");
      return `${label}: ${formatted || "No answer"}`;
    });
    return lines.length ? lines.join("\n") : "No answer submitted.";
  }

  const answer = String(value ?? "").trim();
  return answer || "No answer submitted.";
}

function gradeEntry(value: unknown, questionIndex: number) {
  if (!Array.isArray(value)) return null;
  const found = value.find(
    (item) => Boolean(item) && typeof item === "object" && Number((item as Record<string, unknown>).questionIndex) === questionIndex,
  );
  if (!found || typeof found !== "object") return null;
  const record = found as Record<string, unknown>;
  const points = Number(record.points);
  const earned = Number(record.earnedPoints);
  return {
    correct: Boolean(record.correct),
    points: Number.isFinite(points) ? points : null,
    earned_points: Number.isFinite(earned) ? Math.round(earned * 100) / 100 : record.correct ? (Number.isFinite(points) ? points : 1) : 0,
  };
}

function scorePointsFor(value: unknown) {
  if (!Array.isArray(value)) return { earned: 0, total: 0 };
  return value.reduce(
    (sum, item) => {
      const grade = asObject(item);
      const points = Number(grade.points ?? 0);
      const earned = Number(grade.earnedPoints);
      return {
        earned: sum.earned + (Number.isFinite(earned) ? earned : grade.correct ? points : 0),
        total: sum.total + (Number.isFinite(points) ? points : 0),
      };
    },
    { earned: 0, total: 0 },
  );
}

function formatDateTime(date: Date) {
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Kigali",
  }).format(date);
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = mobileSession(request);
  if (!session) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });

  const { id } = await context.params;
  const submissionId = Number(id);
  if (!Number.isInteger(submissionId) || submissionId <= 0) {
    return NextResponse.json({ message: "Submission not found." }, { status: 404 });
  }

  try {
    const user = await withDatabaseRetry(() => prisma.user.findFirst({
      where: { id: session.userId, status: "active", sessionVersion: session.sessionVersion },
      select: { id: true },
    }));
    if (!user) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });

    const submission = await withDatabaseRetry(() => prisma.formSubmission.findFirst({
      where: { id: submissionId, userId: user.id, deletedAt: null },
      include: { form: true, commitment: true },
    }));
    if (!submission) {
      return NextResponse.json({ message: "Submission not found." }, { status: 404 });
    }

    if (submission.commitment) {
      const commitment = submission.commitment;
      const snapshot = commitment.snapshot as unknown as CommitmentSnapshot;
      const changes = parseCommitmentChanges(commitment.profileChanges);
      const formSettings = parseIntercessionFormSettings(submission.form.settings);
      const questions = parseIntercessionFormQuestions(snapshot.questions);

      return NextResponse.json({
        kind: "commitment",
        id: submission.id,
        commitment_id: commitment.id,
        year: commitment.year,
        accepted_at: new Intl.DateTimeFormat("en-GB", {
          timeZone: "Africa/Kigali",
          dateStyle: "long",
          timeStyle: "medium",
        }).format(commitment.acceptedAt),
        form_title: snapshot.formTitle,
        form_description: snapshot.formDescription || null,
        member_name: snapshot.memberName,
        allow_view_response: formSettings.allow_view_response,
        profile: formSettings.allow_view_response
          ? snapshot.profile.map((field) => ({
              key: field.key,
              label: field.label,
              value: commitmentProfileDisplay(field.key, field.value),
            }))
          : [],
        questions: formSettings.allow_view_response
          ? questions
              .filter((question) => Object.prototype.hasOwnProperty.call(snapshot.answers, `question_${questions.indexOf(question)}`))
              .map((question) => {
                const rawAnswer = intercessionAnswerForQuestion(snapshot.answers, questions, question.id);
                const isFileUrl =
                  question.type === "file_upload"
                  && typeof rawAnswer === "string"
                  && /^(?:\/uploads\/form-answers\/|https:\/\/[^/]+\.public\.blob\.vercel-storage\.com\/uploads\/form-answers\/)/.test(rawAnswer);
                return {
                  id: question.id,
                  label: question.label,
                  images: question.images,
                  answer: isFileUrl ? rawAnswer : intercessionAnswerText(rawAnswer),
                  answer_is_file: isFileUrl,
                };
              })
          : [],
        profile_changes: formSettings.allow_view_response
          ? changes.map((change) => ({
              key: change.key,
              label: change.label,
              before: commitmentProfileDisplay(change.key, change.before),
              after: commitmentProfileDisplay(change.key, change.after),
            }))
          : [],
      }, { headers: { "Cache-Control": "no-store" } });
    }

    const settings = asObject(submission.form.settings);
    const answers = asObject(submission.answers);
    const comment = intercessionQuizComment(submission.answers);
    const questions = parseQuestions(submission.questionSnapshot ?? submission.form.questions);
    const allowViewResponse = settings.allow_view_response !== false;
    const showQuestionNumbers = settings.show_question_numbers !== false;
    const showCorrectAnswers = settings.show_correct_answers !== false;
    const allowPartialPoints = settings.allow_partial_points !== false;
    const resultInput = {
      isQuiz: Boolean(settings.is_quiz),
      releaseGrade: String(settings.release_grade ?? "never"),
      score: submission.score,
      isReleased: submission.isReleased,
    };
    const resultState = memberResultState(resultInput);
    const canViewScore = memberCanViewScore(resultInput);
    const scorePoints = scorePointsFor(submission.manualGrades);
    const resultStatus = memberResultLabel(resultState);
    const statusLabel = canViewScore && scorePoints.total > 0
      ? `${formatIntercessionMarks(scorePoints.earned)} / ${formatIntercessionMarks(scorePoints.total)}`
      : resultStatus;

    return NextResponse.json({
      kind: "submission",
      id: submission.id,
      form_id: submission.formId,
      form_title: submission.form.title,
      form_title_plain: intercessionRichTextToPlainText(submission.form.title),
      form_description: submission.form.description,
      submitted_at: formatDateTime(submission.submittedAt),
      is_quiz: resultInput.isQuiz,
      result_state: resultState,
      result_status: resultStatus,
      status_label: statusLabel,
      can_view_score: canViewScore,
      allow_view_response: allowViewResponse,
      show_question_numbers: showQuestionNumbers,
      show_correct_answers: showCorrectAnswers,
      allow_partial_points: allowPartialPoints,
      score: canViewScore ? submission.score : null,
      earned_points: canViewScore && scorePoints.total > 0 ? scorePoints.earned : null,
      total_points: canViewScore && scorePoints.total > 0 ? scorePoints.total : null,
      comment: allowViewResponse ? comment : "",
      questions: allowViewResponse
        ? questions.map((question, displayIndex) => {
            const rawAnswer = answers[`question_${question.index}`];
            const isFileUrl =
              question.type === "file_upload"
              && typeof rawAnswer === "string"
              && (rawAnswer.startsWith("/") || /^https?:\/\//.test(rawAnswer));
            const grade = canViewScore ? gradeEntry(submission.manualGrades, question.index) : null;
            const correctText =
              resultInput.isQuiz && canViewScore && showCorrectAnswers ? correctAnswerText(question) : "";

            return {
              index: question.index,
              display_number: showQuestionNumbers ? displayIndex + 1 : null,
              type: question.type,
              label: question.label,
              description: question.description,
              images: question.images,
              answer: isFileUrl ? String(rawAnswer) : answerText(rawAnswer, question.rows),
              answer_is_file: isFileUrl,
              correct: grade?.correct ?? null,
              earned_points: grade?.earned_points ?? null,
              points: grade?.points ?? null,
              correct_response: correctText || null,
              partial_credit_deducted:
                resultInput.isQuiz
                && canViewScore
                && allowPartialPoints
                && intercessionPartialCreditWasDeducted(question, rawAnswer, question.index),
            };
          })
        : [],
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Mobile form submission detail failed.", error);
    return NextResponse.json({ message: "Unable to load submission details." }, { status: 503 });
  }
}
