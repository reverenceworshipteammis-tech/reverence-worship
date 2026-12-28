import "server-only";

import { createHash, randomBytes } from "crypto";
import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";
import { del as deleteBlob, put } from "@vercel/blob";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import type { Prisma } from "@/generated/prisma/client";
import {
  formatIntercessionKigaliTime,
  intercessionFormAvailability,
  intercessionFormIsPublished,
  intercessionPartialCreditWasDeducted,
  isIntercessionAnswerable,
  normalizeIntercessionRespondentName,
  parseIntercessionFormQuestions,
  parseIntercessionFormSettings,
  parseIntercessionVisitorFields,
  scoreIntercessionQuiz,
  visibleIntercessionQuestions,
  type IntercessionFormAnswer,
  type IntercessionFormQuestion,
} from "@/lib/intercession-form-domain";
import {
  intercessionAnswerForQuestion,
  intercessionQuizComment,
  intercessionSubmissionQuestions,
  parseIntercessionQuizComment,
} from "@/lib/intercession-response-data";
import { intercessionRichTextToPlainText } from "@/lib/intercession-rich-text";
import { recordMembershipCommitment } from "@/lib/membership-commitment-record";
import { notifyEmailAddress, notifyUsers, userIdsWithPermission } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";

const RESPONSE_FILE_MIME_EXTENSIONS: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "application/pdf": ".pdf",
  "application/msword": ".doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
};
const MAX_RESPONSE_FILE_BYTES = 10 * 1024 * 1024;

export type FormSubmissionUser = {
  id: number;
  name: string;
};

export type SubmitSpiritualFormResponseDetail = {
  questionIndex: number;
  question: string;
  type: string;
  answer: string;
  correctResponse: string | null;
  correct: boolean | null;
  partialCreditDeducted: boolean;
  earnedPoints: number;
  points: number;
};

export type SubmitSpiritualFormResult = {
  ok: boolean;
  message: string;
  redirectUrl?: string;
  score?: number | null;
  earnedPoints?: number | null;
  totalPoints?: number | null;
  responseDetails?: SubmitSpiritualFormResponseDetail[];
  editUrl?: string;
  submissionId?: number;
};

export function formTokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function newFormToken() {
  return randomBytes(32).toString("base64url");
}

export async function logIntercessionActivity(
  userId: number | null,
  action: string,
  metadata: Prisma.InputJsonObject,
) {
  await prisma.activityLog.create({ data: { userId, action, module: "intercession", metadata } });
}

function publicAppUrl(pathname: string) {
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? process.env.APP_URL ?? "").replace(/\/$/, "");
  return base ? `${base}${pathname}` : pathname;
}

function readString(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function readValues(formData: FormData, key: string) {
  return formData.getAll(key).filter((value): value is string => typeof value === "string");
}

function formatImmediateAnswer(value: IntercessionFormAnswer | undefined, rows: string[]) {
  if (Array.isArray(value)) return value.length ? value.join(", ") : "No answer submitted.";
  if (value && typeof value === "object") {
    const lines = Object.entries(value).map(([key, rowAnswer], index) => {
      const rowIndex = Number(key.match(/_(\d+)$/)?.[1] ?? index);
      const label = rows[rowIndex] ?? `Row ${rowIndex + 1}`;
      const formatted = Array.isArray(rowAnswer) ? rowAnswer.join(", ") : String(rowAnswer ?? "");
      return `${label}: ${formatted || "No answer"}`;
    });
    return lines.join("\n") || "No answer submitted.";
  }
  return String(value ?? "").trim() || "No answer submitted.";
}

function formatCorrectAnswer(question: IntercessionFormQuestion) {
  if (question.type === "checkboxes" && Array.isArray(question.correctAnswers)) return question.correctAnswers.join(", ");
  if (!["multiple_choice_grid", "checkbox_grid"].includes(question.type)) return question.correctAnswer;
  const lines = Object.entries(question.correctAnswers).map(([key, answer], index) => {
    const rowIndex = Number(key.match(/_(\d+)$/)?.[1] ?? index);
    const label = question.rows[rowIndex] ?? `Row ${rowIndex + 1}`;
    return `${label}: ${Array.isArray(answer) ? answer.join(", ") : answer}`;
  });
  return lines.length ? lines.join("\n") : question.correctAnswer;
}

function formSubmissionErrorMessage(error: unknown) {
  if (!(error instanceof Error)) return "The form could not be submitted. Please try again.";
  if (error.name.startsWith("Prisma") || error.message.includes("prisma.") || error.message.includes("Raw query failed")) {
    console.error("Form submission database operation failed", error);
    return "The form could not be submitted. Please try again.";
  }
  return error.message;
}

function validateVisitorDetails(fieldsValue: unknown, formData: FormData) {
  const fields = parseIntercessionVisitorFields(fieldsValue);
  const details = [] as Array<{ fieldId: string; label: string; type: string; value: string | string[] }>;

  for (const field of fields) {
    const key = `visitor_${field.id}`;
    const value = field.type === "checkboxes"
      ? readValues(formData, key).map((item) => item.trim()).filter(Boolean).slice(0, 30)
      : (readString(formData, key) ?? "").slice(0, field.id === "full_name" ? 150 : 2000);
    const values = Array.isArray(value) ? value : value ? [value] : [];
    if (field.required && values.length === 0) return { ok: false as const, message: `${field.label} is required.` };
    if (field.type === "email" && values[0] && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values[0])) return { ok: false as const, message: `Enter a valid ${field.label.toLowerCase()}.` };
    if (field.type === "phone" && values[0] && !/^\+?[0-9][0-9 ()-]{4,29}$/.test(values[0])) return { ok: false as const, message: `Enter a valid ${field.label.toLowerCase()}.` };
    if (field.type === "number" && values[0] && !Number.isFinite(Number(values[0]))) return { ok: false as const, message: `${field.label} must be a number.` };
    if (field.type === "date" && values[0] && !/^\d{4}-\d{2}-\d{2}$/.test(values[0])) return { ok: false as const, message: `Enter a valid ${field.label.toLowerCase()}.` };
    if (["select", "checkboxes"].includes(field.type) && values.some((item) => !field.options.includes(item))) return { ok: false as const, message: `${field.label} contains an invalid option.` };
    details.push({ fieldId: field.id, label: field.label, type: field.type, value });
  }

  return { ok: true as const, details };
}

async function isRecognizedResponseFile(file: File) {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (file.type === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (file.type === "image/png") return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  if (file.type === "image/webp") return String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  if (file.type === "application/pdf") return String.fromCharCode(...bytes.slice(0, 4)) === "%PDF";
  if (file.type === "application/msword") return bytes.slice(0, 8).every((value, index) => value === [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1][index]);
  if (file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") return bytes[0] === 0x50 && bytes[1] === 0x4b;
  return false;
}

async function saveResponseFile(file: File) {
  const extension = RESPONSE_FILE_MIME_EXTENSIONS[file.type];
  if (!extension || !(await isRecognizedResponseFile(file))) throw new Error("Upload a valid JPG, PNG, WebP, PDF, DOC, or DOCX file.");
  if (file.size > MAX_RESPONSE_FILE_BYTES) throw new Error("Each response file must be 10 MB or smaller.");
  const filename = `${Date.now()}-${crypto.randomUUID()}${extension}`;
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const blob = await put(`uploads/form-answers/${filename}`, file, { access: "public", contentType: file.type });
    return blob.url;
  }
  if (process.env.VERCEL) throw new Error("File answers require Vercel Blob. Add BLOB_READ_WRITE_TOKEN in Vercel Environment Variables.");
  const uploadDirectory = path.join(process.cwd(), "public", "uploads", "form-answers");
  await mkdir(uploadDirectory, { recursive: true });
  await writeFile(path.join(uploadDirectory, filename), Buffer.from(await file.arrayBuffer()));
  return `/uploads/form-answers/${filename}`;
}

export function isManagedResponseFilePath(value: string) {
  return value.startsWith("/uploads/form-answers/") || /^https:\/\/[^/]+\.public\.blob\.vercel-storage\.com\/uploads\/form-answers\//.test(value);
}

export async function deleteResponseFile(value: string) {
  if (!isManagedResponseFilePath(value)) return;
  if (value.startsWith("https://")) return void await deleteBlob(value).catch(() => undefined);
  await unlink(path.join(process.cwd(), "public", "uploads", "form-answers", path.basename(value))).catch(() => undefined);
}

export function responseFilePaths(value: unknown): string[] {
  if (typeof value === "string") return isManagedResponseFilePath(value) ? [value] : [];
  if (Array.isArray(value)) return value.flatMap(responseFilePaths);
  if (value && typeof value === "object") return Object.values(value as Record<string, unknown>).flatMap(responseFilePaths);
  return [];
}

export async function executeSpiritualFormSubmission(
  formId: number,
  formData: FormData,
  resolveUser: (requireLogin: boolean) => Promise<FormSubmissionUser | null>,
): Promise<SubmitSpiritualFormResult> {
  const form = await prisma.spiritualForm.findUnique({
    where: { id: formId },
    select: { id: true, title: true, description: true, questions: true, settings: true, isActive: true, version: true, _count: { select: { submissions: { where: { deletedAt: null } } } } },
  });
  if (!form) return { ok: false, message: "Form not found." };

  const requestedEditToken = readString(formData, "editToken") ?? "";
  const editSubmission = requestedEditToken ? await prisma.formSubmission.findUnique({
    where: { editTokenHash: formTokenHash(requestedEditToken) },
    select: { id: true, formId: true, userId: true, answers: true, respondentDetails: true, questionSnapshot: true, formVersion: true, editUntil: true, deletedAt: true },
  }) : null;
  if (requestedEditToken && (!editSubmission || editSubmission.formId !== formId || editSubmission.deletedAt || !editSubmission.editUntil || editSubmission.editUntil < new Date())) {
    return { ok: false, message: "This response editing link is invalid or has expired." };
  }

  const settings = parseIntercessionFormSettings(form.settings);
  const user = await resolveUser(settings.require_login);
  if (settings.require_login && !user) {
    return { ok: false, message: "Sign-in is required to submit this form." };
  }
  if (settings.commitment) {
    if (requestedEditToken) return { ok: false, message: "An accepted commitment cannot be edited." };
    if (Number(formData.get("commitment_version")) !== form.version) return { ok: false, message: "This commitment form has changed. Reload it before submitting." };
  }
  if (editSubmission && await prisma.membershipCommitment.findUnique({ where: { submissionId: editSubmission.id }, select: { id: true } })) return { ok: false, message: "An accepted commitment cannot be edited." };
  if (editSubmission?.userId && editSubmission.userId !== user?.id) return { ok: false, message: "Sign in with the account that submitted this response." };
  if (editSubmission && !settings.allow_response_editing) return { ok: false, message: "Response editing is disabled for this form." };
  const availability = editSubmission
    ? !form.isActive ? "This form is archived." : !intercessionFormIsPublished(settings) ? "This form is not published." : null
    : intercessionFormAvailability(settings, form.isActive, form._count.submissions);
  if (availability) return { ok: false, message: availability };

  const quizComment = settings.is_quiz
    ? parseIntercessionQuizComment(formData.get("quiz_comment"))
    : { ok: true as const, comment: editSubmission ? intercessionQuizComment(editSubmission.answers) : "" };
  if (!quizComment.ok) return quizComment;

  const respondentName = user?.name ?? normalizeIntercessionRespondentName(formData.get("profile_name") ?? formData.get("respondent_name"));
  const visitorDetails = !user && !settings.commitment ? validateVisitorDetails(settings.visitor_fields, formData) : { ok: true as const, details: [] };
  if (!visitorDetails.ok) return { ok: false, message: visitorDetails.message };
  const visitorName = !user
    ? settings.commitment ? normalizeIntercessionRespondentName(formData.get("profile_name")) : normalizeIntercessionRespondentName(visitorDetails.details.find((detail) => detail.fieldId === "full_name")?.value)
    : respondentName;
  if (!user && visitorName.length < 2) return { ok: false, message: "Enter your full name before submitting the form." };

  const questions = editSubmission ? intercessionSubmissionQuestions(editSubmission.questionSnapshot, form.questions) : parseIntercessionFormQuestions(form.questions);
  const rawAnswers: Record<string, IntercessionFormAnswer> = {};
  const answersByQuestionId: Record<string, IntercessionFormAnswer> = {};
  const pendingFiles = new Map<number, File>();
  for (const [index, question] of questions.entries()) {
    if (!isIntercessionAnswerable(question.type)) continue;
    const key = `question_${index}`;
    let answer: IntercessionFormAnswer;
    if (question.type === "checkboxes") answer = readValues(formData, key);
    else if (["multiple_choice_grid", "checkbox_grid"].includes(question.type)) {
      answer = Object.fromEntries(question.rows.map((_row, rowIndex) => [
        `row_${rowIndex}`,
        question.type === "checkbox_grid" ? readValues(formData, `${key}_${rowIndex}`) : readString(formData, `${key}_${rowIndex}`) ?? "",
      ]));
    } else if (question.type === "file_upload") {
      const value = formData.get(key);
      if (value instanceof File && value.size > 0) pendingFiles.set(index, value);
      const existing = editSubmission ? intercessionAnswerForQuestion(editSubmission.answers, questions, question.id) : null;
      answer = value instanceof File && value.size > 0 ? value.name.slice(0, 500) : typeof existing === "string" ? existing : "";
    } else answer = (readString(formData, key) ?? "").slice(0, 20_000);
    rawAnswers[key] = answer;
    answersByQuestionId[question.id] = answer;
  }

  const visible = visibleIntercessionQuestions(questions, answersByQuestionId);
  const visibleIndexes = new Set(visible.filter(({ question }) => isIntercessionAnswerable(question.type)).map(({ index }) => index));
  const answers: Record<string, IntercessionFormAnswer> = {};
  for (const { question, index } of visible) {
    if (!isIntercessionAnswerable(question.type)) continue;
    const key = `question_${index}`;
    const answer = rawAnswers[key];
    const values = Array.isArray(answer)
      ? answer
      : answer && typeof answer === "object"
        ? Object.values(answer).flatMap((value) => Array.isArray(value) ? value : [value])
        : [answer];
    const nonEmpty = values.some((value) => String(value ?? "").trim());
    if (question.required && !nonEmpty) return { ok: false, message: `Please answer required question ${index + 1}.` };
    if (["multiple_choice", "membership_type", "dropdown", "checkboxes"].includes(question.type)) {
      if (values.some((value) => value && !question.options.includes(String(value)))) return { ok: false, message: `Question ${index + 1} contains an invalid option.` };
    }
    if (["linear_scale", "rating"].includes(question.type) && nonEmpty) {
      const selected = Number(values[0]);
      const min = question.type === "rating" ? 1 : question.min;
      if (!Number.isInteger(selected) || selected < min || selected > question.max) return { ok: false, message: `Question ${index + 1} contains an invalid value.` };
    }
    if (question.type === "date" && nonEmpty && !/^\d{4}-\d{2}-\d{2}$/.test(String(values[0]))) return { ok: false, message: `Question ${index + 1} contains an invalid date.` };
    if (question.type === "time" && nonEmpty && !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(values[0]))) return { ok: false, message: `Question ${index + 1} contains an invalid time.` };
    if (["multiple_choice_grid", "checkbox_grid"].includes(question.type)) {
      const rows = answer && typeof answer === "object" && !Array.isArray(answer) ? answer : {};
      for (const [rowIndex, row] of question.rows.entries()) {
        const selected = rows[`row_${rowIndex}`];
        const rowValues = Array.isArray(selected) ? selected : selected ? [selected] : [];
        if (question.required && rowValues.length === 0) return { ok: false, message: `Please answer ${row} in question ${index + 1}.` };
        if (rowValues.some((value) => !question.columns.includes(value))) return { ok: false, message: `Question ${index + 1} contains an invalid grid option.` };
      }
    }
    answers[key] = answer;
  }

  const uploadedFiles: string[] = [];
  try {
    for (const [index, file] of pendingFiles) {
      if (!visibleIndexes.has(index)) continue;
      const uploaded = await saveResponseFile(file);
      uploadedFiles.push(uploaded);
      answers[`question_${index}`] = uploaded;
      answersByQuestionId[questions[index].id] = uploaded;
    }
  } catch (error) {
    await Promise.all(uploadedFiles.map(deleteResponseFile));
    return { ok: false, message: error instanceof Error ? error.message : "The answer file could not be uploaded." };
  }

  const responseKeyRaw = readString(formData, "respondentKey") ?? "";
  const responseKey = user ? `user:${user.id}` : /^[a-zA-Z0-9:_-]{8,200}$/.test(responseKeyRaw) ? `guest:${responseKeyRaw}` : "";
  if (!user && settings.limit_one_response && !responseKey) {
    await Promise.all(uploadedFiles.map(deleteResponseFile));
    return { ok: false, message: "Your browser could not create a response key. Refresh this page and try again." };
  }
  if (responseKey) answers.__respondentKey = responseKey;
  if (quizComment.comment) answers.__quizComment = quizComment.comment;

  const quizResult = settings.is_quiz
    ? scoreIntercessionQuiz(questions, answers, visibleIndexes, settings.allow_partial_points)
    : { score: null, grades: [], earnedPoints: 0, totalPoints: 0 };
  const storedAnswers = { ...answers, __byQuestionId: answersByQuestionId };
  const startedAtValue = readString(formData, "startedAt");
  const parsedStartedAt = startedAtValue ? new Date(startedAtValue) : null;
  const now = new Date();
  const startedAt = parsedStartedAt && !Number.isNaN(parsedStartedAt.getTime()) && parsedStartedAt <= now && now.getTime() - parsedStartedAt.getTime() <= 7 * 86_400_000 ? parsedStartedAt : null;
  const completionSeconds = startedAt ? Math.max(1, Math.round((now.getTime() - startedAt.getTime()) / 1000)) : null;
  const generatedEditToken = !editSubmission && !settings.commitment && settings.allow_response_editing ? newFormToken() : null;
  const activeEditToken = requestedEditToken || generatedEditToken || "";
  const editUntil = generatedEditToken ? new Date(now.getTime() + settings.response_edit_hours * 3_600_000) : editSubmission?.editUntil ?? null;

  try {
    const submission = await prisma.$transaction(async (tx) => {
      const lockKey = `intercession-form:${formId}`;
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))::text AS "lock"`;
      await tx.$queryRaw`SELECT "id" FROM "forms" WHERE "id" = ${formId} FOR UPDATE`;
      const freshForm = await tx.spiritualForm.findUnique({ where: { id: formId }, select: { id: true, title: true, description: true, questions: true, version: true, settings: true, isActive: true, _count: { select: { submissions: { where: { deletedAt: null } } } } } });
      if (!freshForm) throw new Error("Form not found.");
      const freshSettings = parseIntercessionFormSettings(freshForm.settings);
      if ((settings.commitment || freshSettings.commitment) && freshForm.version !== form.version) throw new Error("This commitment form has changed. Reload it before submitting.");
      const freshAvailability = editSubmission
        ? !freshForm.isActive ? "This form is archived." : !intercessionFormIsPublished(freshSettings) ? "This form is not published." : null
        : intercessionFormAvailability(freshSettings, freshForm.isActive, freshForm._count.submissions);
      if (freshAvailability) throw new Error(freshAvailability);
      if (!editSubmission && settings.limit_one_response) {
        if (user && await tx.formSubmission.findFirst({ where: { formId, userId: user.id, deletedAt: null }, select: { id: true } })) throw new Error("You already submitted this form.");
        if (!user) {
          const existingAnswers = await tx.formSubmission.findMany({ where: { formId, userId: null, deletedAt: null }, select: { answers: true } });
          if (existingAnswers.some((item) => (item.answers as Record<string, unknown> | null)?.__respondentKey === responseKey)) throw new Error("You already submitted this form from this browser.");
        }
      }
      const releaseNow = settings.is_quiz && settings.release_grade === "immediately";
      const submissionData = {
        formId, userId: user?.id ?? null, respondentName: visitorName,
        respondentDetails: !user ? visitorDetails.details as Prisma.InputJsonValue : undefined,
        answers: storedAnswers as Prisma.InputJsonValue,
        questionSnapshot: (editSubmission?.questionSnapshot ?? form.questions) as Prisma.InputJsonValue,
        formVersion: editSubmission?.formVersion ?? form.version,
        manualGrades: settings.is_quiz ? quizResult.grades as Prisma.InputJsonValue : undefined,
        score: settings.is_quiz ? quizResult.score : null,
        isReleased: releaseNow, releasedAt: releaseNow ? new Date() : null,
        startedAt,
        completionSeconds,
        editTokenHash: generatedEditToken ? formTokenHash(generatedEditToken) : editSubmission ? undefined : null,
        editUntil,
        ...(editSubmission ? { reviewedAt: null, reviewedBy: null } : {}),
      };
      const created = editSubmission
        ? await tx.formSubmission.update({ where: { id: editSubmission.id }, data: submissionData })
        : await tx.formSubmission.create({ data: submissionData });
      if (freshSettings.commitment) {
        await recordMembershipCommitment(tx, { form: freshForm, userId: user?.id ?? null, submissionId: created.id, formData, answers: storedAnswers });
      }
      if (user) await tx.notification.deleteMany({ where: { userId: user.id, sourceType: "spiritual_form", sourceId: formId } });
      return created;
    }, { isolationLevel: "ReadCommitted" });

    if (settings.commitment) {
      after(async () => {
        await Promise.allSettled([
          ...(user ? [notifyUsers({ userIds: [user.id], type: "form", title: "Commitment accepted", message: `Your membership commitment for ${settings.commitment!.year} has been received.`, link: settings.allow_view_response ? "/admin/forms/commitments/mine" : "/admin/forms?section=results", sourceType: "form_submission", sourceId: submission.id, dedupeKey: `commitment:${submission.id}:receipt` })] : []),
          ...(settings.notify_on_submit ? [userIdsWithPermission("intercession", "view-submissions").then((userIds) => notifyUsers({ userIds, type: "form", title: "Membership commitment received", message: `${visitorName} accepted the membership commitment for ${settings.commitment!.year}.`, link: "/admin/forms/commitments", sourceType: "form_submission", sourceId: submission.id, dedupeKey: `commitment:${submission.id}:admin`, includeConfiguredRecipients: true }))] : []),
        ]);
      });
      revalidatePath("/admin/forms");
      revalidatePath("/admin/forms/commitments");
      revalidatePath("/admin/forms/commitments/mine");
      revalidatePath("/admin/profile");
      revalidatePath("/admin/users");
      return { ok: true, message: settings.thank_you_message, redirectUrl: user ? "/admin/forms?section=results" : "", submissionId: submission.id };
    }

    if (settings.notify_on_submit) {
      const adminIds = [...new Set([
        ...await userIdsWithPermission("intercession", "view-submissions"),
        ...await userIdsWithPermission("intercession", "view-results"),
      ])];
      await notifyUsers({
        userIds: adminIds, type: "form", title: "New form response",
        message: `${visitorName} ${editSubmission ? "updated" : "submitted"} ${intercessionRichTextToPlainText(form.title)}.`,
        link: `/admin/forms/${form.id}/submissions`, sourceType: "form_submission", sourceId: submission.id,
        dedupeKey: `form-submission:${submission.id}`,
        includeConfiguredRecipients: true,
      });
    }
    if (!editSubmission && settings.send_response_receipt) {
      const editPath = generatedEditToken ? `/forms/${form.id}/edit/${generatedEditToken}` : "";
      if (user) {
        await notifyUsers({
          userIds: [user.id], type: "form", title: "Response received",
          message: `Your response to ${intercessionRichTextToPlainText(form.title)} was received.`,
          link: editPath || "/admin/forms?section=results", sourceType: "form_submission", sourceId: submission.id,
          dedupeKey: `form-submission:${submission.id}:receipt`,
        });
      } else {
        const email = visitorDetails.details.find((detail) => detail.type === "email")?.value;
        if (typeof email === "string" && email) {
          await notifyEmailAddress(email, `Response received: ${intercessionRichTextToPlainText(form.title)}`, `Thank you, ${visitorName}. Your response has been recorded.${editPath ? ` You may edit it until ${editUntil?.toLocaleString("en-RW", { timeZone: "Africa/Kigali" })}: ${publicAppUrl(editPath)}` : ""}`, "form");
        }
      }
      await prisma.formSubmission.update({ where: { id: submission.id }, data: { receiptSentAt: new Date() } });
    }
    if (editSubmission) {
      const retainedPaths = new Set(responseFilePaths(storedAnswers));
      await Promise.all(responseFilePaths(editSubmission.answers).filter((filePath) => !retainedPaths.has(filePath)).map(deleteResponseFile));
    }
    await logIntercessionActivity(user?.id ?? null, editSubmission ? "intercession.response.edited" : "intercession.response.submitted", { formId, submissionId: submission.id, formVersion: editSubmission?.formVersion ?? form.version });
    revalidatePath("/admin/forms");
    revalidatePath(`/admin/forms/${form.id}/submissions`);
    const successMessage = editSubmission
      ? "Your response has been updated."
      : settings.submit_button_style === "attendance"
        ? `Attendance recorded for ${visitorName || "you"} at ${formatIntercessionKigaliTime(submission.submittedAt)}.`
        : settings.thank_you_message;
    const releaseScore = settings.is_quiz && settings.release_grade === "immediately";
    const gradeByQuestionIndex = new Map(quizResult.grades.map((grade) => [grade.questionIndex, grade]));
    const responseDetails = releaseScore && settings.allow_view_response
      ? [...visibleIndexes].sort((a, b) => a - b).flatMap((questionIndex) => {
        const question = questions[questionIndex];
        if (!question) return [];
        const grade = gradeByQuestionIndex.get(questionIndex);
        const rawAnswer = answers[`question_${questionIndex}`];
        const answer = question.type === "file_upload" && rawAnswer
          ? `File uploaded: ${String(rawAnswer).split(/[\\/]/).at(-1)}`
          : formatImmediateAnswer(rawAnswer, question.rows);
        const correctResponse = settings.show_correct_answers && question.type !== "file_upload" ? formatCorrectAnswer(question) : "";
        return [{
          questionIndex,
          question: question.label,
          type: question.type,
          answer,
          correctResponse: correctResponse || null,
          correct: grade?.correct ?? null,
          partialCreditDeducted: settings.allow_partial_points && intercessionPartialCreditWasDeducted(question, rawAnswer, questionIndex),
          earnedPoints: grade?.earnedPoints ?? 0,
          points: grade?.points ?? 0,
        }];
      })
      : [];
    return { ok: true, message: successMessage, redirectUrl: settings.redirect_url, score: releaseScore ? quizResult.score : null, earnedPoints: releaseScore ? quizResult.earnedPoints : null, totalPoints: releaseScore ? quizResult.totalPoints : null, responseDetails, editUrl: activeEditToken ? `/forms/${form.id}/edit/${activeEditToken}` : "", submissionId: submission.id };
  } catch (error) {
    await Promise.all(uploadedFiles.map(deleteResponseFile));
    return { ok: false, message: formSubmissionErrorMessage(error) };
  }
}
