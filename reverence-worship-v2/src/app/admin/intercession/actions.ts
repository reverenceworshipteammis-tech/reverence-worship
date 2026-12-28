"use server";

import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";
import { isDeepStrictEqual } from "node:util";
import { del as deleteBlob, put } from "@vercel/blob";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import type { Prisma } from "@/generated/prisma/client";
import { getCurrentUser, requireAnyPermission, requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { notifyUsers, userIdsWithPermission } from "@/lib/notifications";
import { currentKigaliYear, kigaliDateKey } from "@/lib/calendar-date";
import { intercessionRichTextToPlainText } from "@/lib/intercession-rich-text";
import { getIntercessionPublishingIssues, parseIntercessionQuestionCondition } from "@/lib/intercession-form-rules";
import {
  intercessionGuestFieldConfigurationIssue,
  isIntercessionAnswerable,
  parseIntercessionFormQuestions,
  parseIntercessionFormSettings,
  parseIntercessionVisitorFields,
} from "@/lib/intercession-form-domain";
import {
  deleteResponseFile,
  executeSpiritualFormSubmission,
  formTokenHash,
  logIntercessionActivity,
  newFormToken,
  responseFilePaths,
} from "@/lib/intercession-form-submit";
import {
  isManagedQuestionImagePath,
  MAX_QUESTION_IMAGE_BYTES,
  MAX_QUESTION_IMAGES,
  parseQuestionImages,
  questionImagePaths,
} from "@/lib/intercession-question-images";
import { syncFormSubmissionOptions } from "@/lib/intercession-option-sync";
import { commitmentAcceptanceLabel, parseCommitmentSettings, type CommitmentSnapshot } from "@/lib/membership-commitment";
import { prepareCommitmentFormSettings } from "@/lib/membership-commitment-service";

const QUESTION_IMAGE_MIME_EXTENSIONS: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};
const QUESTION_LIBRARY_SETTING = "intercession_question_library";

async function notifyFormPublished(form: { id: number; title: string; settings?: unknown }, event: string) {
  const commitment = parseCommitmentSettings((form.settings as Record<string, unknown> | null)?.commitment);
  const permittedIds = await userIdsWithPermission("intercession", "submit-forms");
  const userIds = commitment ? (await prisma.user.findMany({ where: { id: { in: permittedIds }, status: "active", membershipType: { in: commitment.membershipTypes } }, select: { id: true } })).map((user) => user.id) : permittedIds;
  await notifyUsers({
    userIds,
    type: "form", title: "New form published", message: `${intercessionRichTextToPlainText(form.title)} is now available for submission.`,
    link: `/admin/forms/${form.id}/take`, sourceType: "spiritual_form", sourceId: form.id,
    dedupeKey: `form:${form.id}:published:${event}`,
  });
}

function readString(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function readBoolean(formData: FormData, key: string) {
  const value = formData.get(key);
  return value === "on" || value === "1" || value === "true";
}

function dateOnly(value: string) {
  return new Date(`${value}T12:00:00.000Z`);
}

function boundedProgress(value: FormDataEntryValue | null) {
  const parsed = Number(value ?? 0);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, Math.min(100, Math.round(parsed)));
}

function getVisitorSettingsIssue(settings: Record<string, unknown>) {
  if (settings.require_login !== false) return null;
  return intercessionGuestFieldConfigurationIssue(settings.visitor_fields);
}

function buildQuestions(formData: FormData) {
  const questionText = readString(formData, "questionText");
  const questionType = readString(formData, "questionType") ?? "short_answer";
  const required = readBoolean(formData, "questionRequired");

  if (!questionText) return [];

  return [
    {
      type: questionType,
      label: questionText,
      required,
      options:
        questionType === "multiple_choice"
          ? (readString(formData, "questionOptions") ?? "")
              .split("\n")
              .map((option) => option.trim())
              .filter(Boolean)
          : [],
      points: 1,
    },
  ];
}

function readJsonArray(formData: FormData, key: string) {
  const raw = readString(formData, key);
  if (!raw) return [];

  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function readJsonObject(formData: FormData, key: string) {
  const raw = readString(formData, key);
  if (!raw) return {};

  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function sanitizeBuilderQuestions(value: unknown[]) {
  return value
    .map((question): Record<string, unknown> | null => {
      if (!question || typeof question !== "object" || Array.isArray(question)) return null;
      const item = question as Record<string, unknown>;
      const type = typeof item.type === "string" ? item.type : "short_answer";
      return {
        ...item,
        correctAnswer: ["checkboxes", "multiple_choice_grid", "checkbox_grid"].includes(type) ? null : item.correctAnswer,
        correctAnswers: type === "checkboxes"
          ? (Array.isArray(item.correctAnswers) ? item.correctAnswers : null)
          : ["multiple_choice_grid", "checkbox_grid"].includes(type)
            ? (item.correctAnswers && typeof item.correctAnswers === "object" && !Array.isArray(item.correctAnswers) ? item.correctAnswers : null)
            : null,
        id: typeof item.id === "string" && item.id ? item.id.slice(0, 100) : crypto.randomUUID(),
        images: parseQuestionImages(item.images),
        condition: parseIntercessionQuestionCondition(item.condition),
      };
    })
    .filter((question): question is Record<string, unknown> => question !== null);
}

async function isRecognizedQuestionImage(file: File) {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (file.type === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (file.type === "image/png") return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  if (file.type === "image/webp") {
    return String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  }
  return false;
}

async function saveQuestionImage(file: File) {
  const extension = QUESTION_IMAGE_MIME_EXTENSIONS[file.type];
  if (!extension || !(await isRecognizedQuestionImage(file))) {
    throw new Error("Only valid JPG, PNG, and WebP images are allowed.");
  }
  if (file.size > MAX_QUESTION_IMAGE_BYTES) {
    throw new Error("Each question image must be 3 MB or smaller.");
  }

  const filename = `${Date.now()}-${crypto.randomUUID()}${extension}`;
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const blob = await put(`uploads/forms/${filename}`, file, {
      access: "public",
      contentType: file.type,
    });
    return blob.url;
  }

  if (process.env.VERCEL) {
    throw new Error("Form image uploads require Vercel Blob. Add BLOB_READ_WRITE_TOKEN in Vercel Environment Variables.");
  }

  const uploadDirectory = path.join(process.cwd(), "public", "uploads", "forms");
  await mkdir(uploadDirectory, { recursive: true });
  await writeFile(path.join(uploadDirectory, filename), Buffer.from(await file.arrayBuffer()));
  return `/uploads/forms/${filename}`;
}

async function deleteQuestionImageFile(imagePath: string) {
  if (!isManagedQuestionImagePath(imagePath)) return;

  if (imagePath.startsWith("https://")) {
    await deleteBlob(imagePath).catch(() => undefined);
    return;
  }

  const filename = path.basename(imagePath);
  await unlink(path.join(process.cwd(), "public", "uploads", "forms", filename)).catch(() => undefined);
}

async function deleteQuestionImagesIfUnreferenced(paths: string[]) {
  const candidates = [...new Set(paths.filter(isManagedQuestionImagePath))];
  if (candidates.length === 0) return;

  const forms = await prisma.spiritualForm.findMany({ select: { questions: true } });
  const referencedPaths = new Set(forms.flatMap((form) => questionImagePaths(form.questions)));
  const snapshots = await prisma.formSubmission.findMany({ select: { questionSnapshot: true } });
  snapshots.flatMap((submission) => questionImagePaths(submission.questionSnapshot)).forEach((imagePath) => referencedPaths.add(imagePath));
  const commitments = await prisma.membershipCommitment.findMany({ select: { snapshot: true } });
  commitments.flatMap((record) => questionImagePaths((record.snapshot as Record<string, unknown> | null)?.questions)).forEach((imagePath) => referencedPaths.add(imagePath));
  await Promise.all(candidates.filter((imagePath) => !referencedPaths.has(imagePath)).map(deleteQuestionImageFile));
}

function revalidateSpiritualFormPaths(formId: number) {
  revalidatePath("/admin/forms");
  revalidatePath(`/admin/forms/${formId}/edit`);
  revalidatePath(`/admin/forms/${formId}/take`);
  revalidatePath(`/admin/forms/${formId}/submissions`);
  revalidatePath(`/forms/${formId}`);
}

export async function uploadSpiritualFormQuestionImages(formData: FormData) {
  await requireAnyPermission("intercession", ["create-forms", "edit-forms"], "/admin/forms");
  const files = formData.getAll("images").filter((value): value is File => value instanceof File && value.size > 0);

  if (files.length === 0) return { ok: false, message: "Select at least one image.", images: [] };
  if (files.length > MAX_QUESTION_IMAGES) return { ok: false, message: "A question can contain no more than 5 images.", images: [] };

  const uploaded: string[] = [];
  try {
    for (const file of files) uploaded.push(await saveQuestionImage(file));
    return {
      ok: true,
      message: `${uploaded.length} image${uploaded.length === 1 ? "" : "s"} uploaded.`,
      images: uploaded.map((imagePath) => ({ id: crypto.randomUUID(), path: imagePath, alt: "", caption: "" })),
    };
  } catch (error) {
    await Promise.all(uploaded.map(deleteQuestionImageFile));
    return { ok: false, message: error instanceof Error ? error.message : "The images could not be uploaded.", images: [] };
  }
}

export async function discardSpiritualFormQuestionImage(imagePath: string) {
  await requireAnyPermission("intercession", ["create-forms", "edit-forms"], "/admin/forms");
  if (!isManagedQuestionImagePath(imagePath)) return { ok: false, message: "Invalid image path." };

  await deleteQuestionImagesIfUnreferenced([imagePath]);
  return { ok: true, message: "Image removed." };
}

function libraryQuestions(value: unknown) {
  return Array.isArray(value) ? sanitizeBuilderQuestions(value).slice(0, 100) : [];
}

export async function getSpiritualFormQuestionLibrary() {
  await requireAnyPermission("intercession", ["create-forms", "edit-forms"], "/admin/forms");
  const setting = await prisma.systemSetting.findUnique({ where: { key: QUESTION_LIBRARY_SETTING }, select: { value: true } });
  return libraryQuestions(setting?.value);
}

export async function saveSpiritualFormQuestionToLibrary(questionValue: unknown) {
  await requireAnyPermission("intercession", ["create-forms", "edit-forms"], "/admin/forms");
  const question = sanitizeBuilderQuestions([questionValue])[0];
  if (!question) return { ok: false, message: "Invalid question.", questions: [] };
  question.images = [];
  const current = await prisma.systemSetting.findUnique({ where: { key: QUESTION_LIBRARY_SETTING }, select: { value: true } });
  const questions = [...libraryQuestions(current?.value), question].slice(-100);
  await prisma.systemSetting.upsert({
    where: { key: QUESTION_LIBRARY_SETTING },
    update: { value: questions as Prisma.InputJsonValue },
    create: { key: QUESTION_LIBRARY_SETTING, value: questions as Prisma.InputJsonValue, group: "intercession" },
  });
  return { ok: true, message: "Question saved to the shared library.", questions };
}

export async function removeSpiritualFormQuestionFromLibrary(questionId: string) {
  await requireAnyPermission("intercession", ["create-forms", "edit-forms"], "/admin/forms");
  const current = await prisma.systemSetting.findUnique({ where: { key: QUESTION_LIBRARY_SETTING }, select: { value: true } });
  const questions = libraryQuestions(current?.value).filter((question) => question.id !== questionId);
  await prisma.systemSetting.upsert({
    where: { key: QUESTION_LIBRARY_SETTING },
    update: { value: questions as Prisma.InputJsonValue },
    create: { key: QUESTION_LIBRARY_SETTING, value: questions as Prisma.InputJsonValue, group: "intercession" },
  });
  return { ok: true, message: "Question removed from the shared library.", questions };
}

async function syncIntercessionActionPlanProgress(actionPlanId: number) {
  const tasks = await prisma.actionPlanTask.findMany({
    where: { actionPlanId },
    select: { progress: true },
  });
  const progress = tasks.length ? Math.round(tasks.reduce((sum, task) => sum + task.progress, 0) / tasks.length) : 0;
  const status = progress === 100 ? "completed" : progress > 0 ? "in_progress" : "pending";

  await prisma.actionPlan.update({
    where: { id: actionPlanId, department: "intercession" },
    data: { progress, status },
  });
}

export async function saveIntercessionActionPlan(formData: FormData) {
  const user = await requirePermission("intercession", "manage-action-plans", "/admin/intercession");
  const id = Number(readString(formData, "id"));
  const title = readString(formData, "title");
  const description = readString(formData, "description");
  const startDateValue = readString(formData, "startDate");
  const dueDateValue = readString(formData, "dueDate");
  const year = Number(readString(formData, "year") || currentKigaliYear());

  if (!title || !startDateValue || !dueDateValue) {
    return { ok: false, message: "Action plan name, start date, and completion date are required." };
  }

  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    return { ok: false, message: "Please select a valid year." };
  }

  if (Number.isFinite(id) && id > 0) {
    await prisma.actionPlan.update({
      where: { id, department: "intercession" },
      data: {
        title,
        description,
        startDate: dateOnly(startDateValue),
        dueDate: dateOnly(dueDateValue),
        year,
      },
    });
  } else {
    await prisma.actionPlan.create({
      data: {
        title,
        description,
        startDate: dateOnly(startDateValue),
        dueDate: dateOnly(dueDateValue),
        department: "intercession",
        year,
        createdBy: user.id,
      },
    });
  }

  revalidatePath("/admin/intercession");
  return { ok: true, message: id ? "Action plan updated successfully." : "Action plan created successfully." };
}

export async function deleteIntercessionActionPlan(id: number) {
  await requirePermission("intercession", "manage-action-plans", "/admin/intercession");

  if (!Number.isInteger(id) || id <= 0) {
    return { ok: false, message: "Action plan not found." };
  }

  await prisma.actionPlan.delete({ where: { id, department: "intercession" } });
  revalidatePath("/admin/intercession");
  return { ok: true, message: "Action plan deleted successfully." };
}

export async function saveIntercessionActionPlanTask(formData: FormData) {
  await requirePermission("intercession", "manage-action-plans", "/admin/intercession");
  const id = Number(readString(formData, "id"));
  const actionPlanId = Number(readString(formData, "actionPlanId"));
  const activity = readString(formData, "activity");
  const targetMilestone = readString(formData, "targetMilestone");
  const estimatedBudget = readString(formData, "estimatedBudget") || "0";
  const startDateValue = readString(formData, "startDate");
  const deadlineValue = readString(formData, "deadline");
  const priority = readString(formData, "priority") ?? "medium";
  const progress = boundedProgress(formData.get("progress"));

  if (!Number.isInteger(actionPlanId) || actionPlanId <= 0 || !activity || !targetMilestone || !deadlineValue) {
    return { ok: false, message: "Action plan, activity, milestone, and deadline are required." };
  }

  const plan = await prisma.actionPlan.findUnique({
    where: { id: actionPlanId, department: "intercession" },
    select: { id: true },
  });

  if (!plan) {
    return { ok: false, message: "Action plan not found." };
  }

  const status = progress >= 100 ? "completed" : progress > 0 ? "in_progress" : "pending";
  const data = {
    actionPlanId,
    taskName: activity,
    activity,
    targetMilestone,
    estimatedBudget,
    startDate: startDateValue ? dateOnly(startDateValue) : null,
    deadline: dateOnly(deadlineValue),
    priority,
    progress,
    status,
    startedAt: progress > 0 ? new Date() : null,
    completedAt: progress >= 100 ? new Date() : null,
  };

  if (Number.isFinite(id) && id > 0) {
    await prisma.actionPlanTask.update({
      where: { id },
      data,
    });
  } else {
    await prisma.actionPlanTask.create({ data });
  }

  await syncIntercessionActionPlanProgress(actionPlanId);
  revalidatePath("/admin/intercession");
  return { ok: true, message: id ? "Task updated successfully." : "Task created successfully." };
}

export async function deleteIntercessionActionPlanTask(id: number) {
  await requirePermission("intercession", "manage-action-plans", "/admin/intercession");

  if (!Number.isInteger(id) || id <= 0) {
    return { ok: false, message: "Task not found." };
  }

  const task = await prisma.actionPlanTask.findUnique({
    where: { id },
    select: { actionPlanId: true, actionPlan: { select: { department: true } } },
  });

  if (!task || task.actionPlan.department !== "intercession") {
    return { ok: false, message: "Task not found." };
  }

  await prisma.actionPlanTask.delete({ where: { id } });
  await syncIntercessionActionPlanProgress(task.actionPlanId);
  revalidatePath("/admin/intercession");
  return { ok: true, message: "Task deleted successfully." };
}

export async function createSpiritualForm(formData: FormData) {
  const user = await requirePermission("intercession", "create-forms", "/admin/forms");
  const title = readString(formData, "title");

  if (!title) {
    return { ok: false, message: "Form title is required." };
  }

  const limitOneResponse = readBoolean(formData, "limitOneResponse");
  const isPublished = readBoolean(formData, "isPublished");

  const form = await prisma.spiritualForm.create({
    data: {
      title,
      description: readString(formData, "description"),
      questions: buildQuestions(formData),
      settings: {
        is_published: isPublished,
        limit_one_response: limitOneResponse,
        release_grade: "immediately",
        allow_partial_points: true,
      },
      isActive: true,
      createdBy: user.id,
    },
  });

  if (isPublished) await notifyFormPublished(form, String(form.createdAt.getTime()));

  revalidatePath("/admin/forms");

  return { ok: true, message: "Form created successfully." };
}

export async function createSpiritualFormFromBuilder(formData: FormData) {
  const user = await requirePermission("intercession", "create-forms", "/admin/forms");
  const title = readString(formData, "title");

  if (!title || !intercessionRichTextToPlainText(title).trim()) {
    return { ok: false, message: "Form title is required." };
  }

  const questions = sanitizeBuilderQuestions(readJsonArray(formData, "questions"));
  const incomingSettings = readJsonObject(formData, "settings");
  const rawVisitorSettingsIssue = incomingSettings.require_login === false ? intercessionGuestFieldConfigurationIssue(incomingSettings.visitor_fields) : null;
  if (rawVisitorSettingsIssue) return { ok: false, message: rawVisitorSettingsIssue };
  const rawSettings = {
    is_published: false,
    limit_one_response: true,
    release_grade: "never",
    allow_partial_points: true,
    ...incomingSettings,
    visitor_fields: parseIntercessionVisitorFields(incomingSettings.visitor_fields),
  };
  const prepared = await prepareCommitmentFormSettings(rawSettings);
  if (!prepared.ok) return prepared;
  const settings = prepared.settings;
  if (settings.commitment && (settings.is_published || settings.submission_opens_at)) await requireAnyPermission("intercession", ["publish-forms", "edit-forms"], "/admin/forms");
  const visitorSettingsIssue = getVisitorSettingsIssue(settings);
  if (visitorSettingsIssue) return { ok: false, message: visitorSettingsIssue };
  if (settings.is_published || settings.commitment && settings.submission_opens_at) {
    const publishingIssues = getIntercessionPublishingIssues(title, questions, settings);
    if (publishingIssues.length > 0) return { ok: false, message: publishingIssues[0].message };
  }

  const form = await prisma.spiritualForm.create({
    data: {
      title,
      description: readString(formData, "description"),
      questions: questions as Prisma.InputJsonValue,
      settings,
      isActive: true,
      createdBy: user.id,
    },
  });

  const discardedImages = readJsonArray(formData, "discardedImages").filter(isManagedQuestionImagePath).slice(0, 100);
  after(async () => {
    revalidatePath("/admin/forms");
    const tasks = [deleteQuestionImagesIfUnreferenced(discardedImages)];
    if (Boolean(settings.is_published)) tasks.push(notifyFormPublished(form, String(form.createdAt.getTime())));
    const results = await Promise.allSettled(tasks);
    if (results.some((result) => result.status === "rejected")) console.error("Form created, but a background notification or cleanup failed.", { formId: form.id });
  });

  return { ok: true, message: "Form created successfully.", formId: form.id };
}

export async function duplicateSpiritualForm(formId: number) {
  const user = await requirePermission("intercession", "create-forms", "/admin/forms");

  if (!Number.isFinite(formId) || formId <= 0) {
    return { ok: false, message: "Invalid form ID." };
  }

  const original = await prisma.spiritualForm.findUnique({
    where: { id: formId },
  });

  if (!original) {
    return { ok: false, message: "Form not found." };
  }

  const originalSettings = (original.settings as Record<string, unknown> | null) ?? {};
  const commitment = parseCommitmentSettings(originalSettings.commitment);
  if (commitment && commitment.year >= 2200) return { ok: false, message: "Choose a commitment year between 2000 and 2200." };
  const nextYear = commitment ? commitment.year + 1 : null;

  const copy = await prisma.spiritualForm.create({
    data: {
      title: commitment ? original.title.includes(String(commitment.year)) ? original.title.replaceAll(String(commitment.year), String(nextYear)) : `${original.title} (${nextYear})` : `Copy of ${original.title}`,
      description: original.description,
      questions: (original.questions ?? []) as Prisma.InputJsonValue,
      settings: {
        ...originalSettings,
        is_published: false,
        ...(commitment ? { commitment: { ...commitment, year: nextYear, acceptanceLabel: commitmentAcceptanceLabel(nextYear!) }, commitment_audience: [], submission_opens_at: "", submission_deadline: "" } : {}),
      } as Prisma.InputJsonValue,
      isActive: commitment ? true : original.isActive,
      createdBy: user.id,
    },
  });

  revalidatePath("/admin/forms");

  return { ok: true, message: "Form duplicated successfully.", formId: copy.id };
}

export async function updateSpiritualFormFromBuilder(formId: number, formData: FormData) {
  await requirePermission("intercession", "edit-forms", "/admin/forms");
  const title = readString(formData, "title");

  if (!title || !intercessionRichTextToPlainText(title).trim()) {
    return { ok: false, message: "Form title is required." };
  }

  const current = await prisma.spiritualForm.findUnique({
    where: { id: formId },
    select: { questions: true, settings: true, version: true, title: true, description: true },
  });

  if (!current) {
    return { ok: false, message: "Form not found." };
  }

  const questions = sanitizeBuilderQuestions(readJsonArray(formData, "questions"));
  const isAutosave = readBoolean(formData, "autosave");
  const rawIncomingSettings = readJsonObject(formData, "settings");
  const rawVisitorSettingsIssue = rawIncomingSettings.require_login === false ? intercessionGuestFieldConfigurationIssue(rawIncomingSettings.visitor_fields) : null;
  if (rawVisitorSettingsIssue) return { ok: false, message: rawVisitorSettingsIssue };
  const incomingSettings = {
    ...rawIncomingSettings,
    visitor_fields: parseIntercessionVisitorFields(rawIncomingSettings.visitor_fields),
  };
  const rawMergedSettings = {
    ...((current.settings as Record<string, unknown> | null) ?? {}),
    ...incomingSettings,
    ...(isAutosave ? { is_published: Boolean((current.settings as Record<string, unknown> | null)?.is_published) } : {}),
  };
  const prepared = await prepareCommitmentFormSettings(rawMergedSettings, current.settings, formId);
  if (!prepared.ok) return prepared;
  const mergedSettings = prepared.settings;
  if (mergedSettings.commitment && (mergedSettings.is_published || mergedSettings.submission_opens_at)) await requireAnyPermission("intercession", ["publish-forms", "edit-forms"], "/admin/forms");
  const visitorSettingsIssue = getVisitorSettingsIssue(mergedSettings);
  if (visitorSettingsIssue) return { ok: false, message: visitorSettingsIssue };
  if (mergedSettings.is_published || mergedSettings.commitment && mergedSettings.submission_opens_at) {
    const publishingIssues = getIntercessionPublishingIssues(title, questions, mergedSettings);
    if (publishingIssues.length > 0) return { ok: false, message: publishingIssues[0].message };
  }
  const removedImagePaths = questionImagePaths(current.questions).filter((imagePath) => !questionImagePaths(questions).includes(imagePath));
  const questionsChanged = !isDeepStrictEqual(current.questions, questions)
    || !isDeepStrictEqual(current.settings, mergedSettings) || current.title !== title || current.description !== readString(formData, "description");
  const updateResult = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "forms" WHERE "id" = ${formId} FOR UPDATE`;
    const fresh = await tx.spiritualForm.findUnique({ where: { id: formId }, select: { version: true, settings: true } });
    if (!fresh || fresh.version !== current.version) return { ok: false as const, message: "The form was updated in another window. Reload before saving your changes." };
    const oldCommitment = parseCommitmentSettings((fresh.settings as Record<string, unknown> | null)?.commitment);
    const newCommitment = parseCommitmentSettings(mergedSettings.commitment);
    if (oldCommitment && oldCommitment.year !== newCommitment?.year && await tx.membershipCommitment.count({ where: { formId } })) return { ok: false as const, message: "Accepted commitments must keep their year. Duplicate this form to start a different year." };
    const form = await tx.spiritualForm.update({ where: { id: formId }, data: {
      title, description: readString(formData, "description"), questions: questions as Prisma.InputJsonValue, settings: mergedSettings,
      ...(questionsChanged ? { version: { increment: 1 } } : {}),
    } });
    // Renamed answer options are applied to submissions already received.
    await syncFormSubmissionOptions(tx, formId, questions);
    return { ok: true as const, form };
  }, { timeout: 30000 });
  if (!updateResult.ok) return updateResult;
  const updated = updateResult.form;

  const wasPublished = Boolean((current.settings as Record<string, unknown> | null)?.is_published);
  const isPublished = Boolean((updated.settings as Record<string, unknown> | null)?.is_published);
  const discardedImages = readJsonArray(formData, "discardedImages").filter(isManagedQuestionImagePath).slice(0, 100);
  after(async () => {
    revalidateSpiritualFormPaths(formId);
    const tasks: Promise<unknown>[] = [];
    if (!wasPublished && isPublished) tasks.push(notifyFormPublished(updated, String(updated.updatedAt.getTime())));
    else if (wasPublished && !isPublished) tasks.push(prisma.notification.deleteMany({ where: { sourceType: "spiritual_form", sourceId: formId } }));
    if (!isAutosave) tasks.push(deleteQuestionImagesIfUnreferenced([...removedImagePaths, ...discardedImages]));
    const results = await Promise.allSettled(tasks);
    if (results.some((result) => result.status === "rejected")) console.error("Form updated, but a background notification or cleanup failed.", { formId });
  });

  return { ok: true, message: "Form updated successfully." };
}

export async function updateSpiritualForm(formId: number, formData: FormData) {
  await requirePermission("intercession", "edit-forms", "/admin/forms");
  const title = readString(formData, "title");

  if (!title) {
    return { ok: false, message: "Form title is required." };
  }

  const current = await prisma.spiritualForm.findUnique({
    where: { id: formId },
    select: { settings: true, questions: true },
  });
  if (parseCommitmentSettings((current?.settings as Record<string, unknown> | null)?.commitment)) return { ok: false, message: "Use the form builder to update an annual commitment." };

  const settings = {
    ...((current?.settings as Record<string, unknown> | null) ?? {}),
    is_published: readBoolean(formData, "isPublished"),
    limit_one_response: readBoolean(formData, "limitOneResponse"),
  };
  const wasPublished = Boolean((current?.settings as Record<string, unknown> | null)?.is_published);

  const nextQuestions = buildQuestions(formData);
  const updated = await prisma.spiritualForm.update({
    where: { id: formId },
    data: {
      title,
      description: readString(formData, "description"),
      questions: nextQuestions,
      settings,
      isActive: true,
      ...(JSON.stringify(current?.questions ?? []) !== JSON.stringify(nextQuestions) ? { version: { increment: 1 } } : {}),
    },
  });

  const isPublished = Boolean((updated.settings as Record<string, unknown> | null)?.is_published);
  if (!wasPublished && isPublished) {
    await notifyFormPublished(updated, String(updated.updatedAt.getTime()));
  } else if (wasPublished && !isPublished) {
    await prisma.notification.deleteMany({ where: { sourceType: "spiritual_form", sourceId: formId } });
  }

  revalidateSpiritualFormPaths(formId);

  return { ok: true, message: "Form updated successfully." };
}

export async function toggleSpiritualFormPublish(formId: number) {
  await requireAnyPermission("intercession", ["publish-forms", "edit-forms"], "/admin/forms");

  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "forms" WHERE "id" = ${formId} FOR UPDATE`;
    const form = await tx.spiritualForm.findUnique({
      where: { id: formId },
      select: { settings: true, title: true, questions: true, updatedAt: true },
    });

    if (!form) return { ok: false as const, message: "Form not found." };

    const settings = (form.settings as Record<string, unknown> | null) ?? {};
    const currentStatus = typeof settings.publication_status === "string" ? String(settings.publication_status).toLowerCase() : Boolean(settings.is_published) ? "published" : "draft";
    const nextStatus = currentStatus === "published" ? "draft" : currentStatus === "draft" ? "review" : "published";
    const nextPublished = nextStatus === "published";

    if (nextPublished) {
      const publishingIssues = getIntercessionPublishingIssues(form.title, form.questions, settings);
      if (publishingIssues.length > 0) {
        return { ok: false as const, message: `Cannot publish: ${publishingIssues[0].message}` };
      }
    }

    const prepared = await prepareCommitmentFormSettings({
      ...settings,
      publication_status: nextStatus,
      is_published: nextPublished,
      ...(!nextPublished && settings.commitment ? { submission_opens_at: "" } : {}),
    }, form.settings, formId);
    if (!prepared.ok) return prepared;
    const updated = await tx.spiritualForm.update({
      where: { id: formId },
      data: {
        settings: prepared.settings,
        updatedAt: form.updatedAt,
        ...(settings.commitment ? { version: { increment: 1 } } : {}),
        ...(nextPublished ? { isActive: true } : {}),
      },
    });
    return { ok: true as const, updated, nextStatus, isCommitment: Boolean(settings.commitment) };
  });
  if (!result.ok) return result;

  if (result.nextStatus === "published" && result.isCommitment) after(() => notifyFormPublished(result.updated, String(result.updated.updatedAt.getTime())));
  else if (result.nextStatus === "published") await notifyFormPublished(result.updated, String(result.updated.updatedAt.getTime()));
  else await prisma.notification.deleteMany({ where: { sourceType: "spiritual_form", sourceId: formId } });

  revalidateSpiritualFormPaths(formId);

  return { ok: true, message: result.nextStatus === "published" ? "Form published." : result.nextStatus === "review" ? "Form moved to review." : "Form returned to draft." };
}

export async function setSpiritualFormArchived(formId: number, archived: boolean) {
  await requireAnyPermission("intercession", ["edit-forms", "manage-forms"], "/admin/forms");
  if (!Number.isInteger(formId) || formId <= 0) return { ok: false, message: "Invalid form." };
  const form = await prisma.spiritualForm.findUnique({ where: { id: formId }, select: { settings: true } });
  if (!form) return { ok: false, message: "Form not found." };
  const settings = (form.settings as Record<string, unknown> | null) ?? {};
  await prisma.spiritualForm.update({
    where: { id: formId },
    data: { isActive: !archived, ...(archived ? { settings: { ...settings, is_published: false } } : {}) },
  });
  if (archived) await prisma.notification.deleteMany({ where: { sourceType: "spiritual_form", sourceId: formId } });
  revalidateSpiritualFormPaths(formId);
  return { ok: true, message: archived ? "Form archived." : "Form restored." };
}

export async function deleteSpiritualForm(formId: number) {
  await requirePermission("intercession", "delete-forms", "/admin/forms");

  const form = await prisma.spiritualForm.findUnique({ where: { id: formId }, select: { questions: true, submissions: { select: { answers: true } } } });
  if (!form) return { ok: false, message: "Form not found." };
  if (await prisma.membershipCommitment.count({ where: { formId } })) return { ok: false, message: "Accepted commitments must be preserved. Archive this form instead." };
  const imagePaths = questionImagePaths(form.questions);

  const deleted = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "forms" WHERE "id" = ${formId} FOR UPDATE`;
    if (await tx.membershipCommitment.count({ where: { formId } })) return false;
    await tx.notification.deleteMany({ where: { sourceType: "spiritual_form", sourceId: formId } });
    await tx.spiritualForm.delete({ where: { id: formId } });
    return true;
  });
  if (!deleted) return { ok: false, message: "Accepted commitments must be preserved. Archive this form instead." };

  revalidateSpiritualFormPaths(formId);
  await deleteQuestionImagesIfUnreferenced(imagePaths);
  await Promise.all(form.submissions.flatMap((submission) => responseFilePaths(submission.answers)).map(deleteResponseFile));

  return { ok: true, message: "Form deleted." };
}

export async function submitSpiritualForm(formId: number, formData: FormData) {
  return executeSpiritualFormSubmission(
    formId,
    formData,
    (requireLogin) => requireLogin ? requirePermission("intercession", "submit-forms", "/admin/forms") : getCurrentUser(),
  );
}

export async function saveSubmissionManualReview(formData: FormData) {
  const reviewer = await requirePermission("intercession", "view-results", "/admin/forms");

  const submissionId = Number(readString(formData, "submissionId"));
  const gradesRaw = readString(formData, "grades");

  if (!Number.isInteger(submissionId) || submissionId <= 0) {
    return { ok: false, message: "Invalid submission." };
  }

  if (!gradesRaw) {
    return { ok: false, message: "Review data is required." };
  }

  const currentSubmission = await prisma.formSubmission.findUnique({
    where: { id: submissionId },
    select: { deletedAt: true, questionSnapshot: true, form: { select: { questions: true, settings: true } } },
  });
  if (!currentSubmission) return { ok: false, message: "Submission not found." };
  if (currentSubmission.deletedAt) return { ok: false, message: "Restore this submission before reviewing it." };
  const reviewSettings = parseIntercessionFormSettings(currentSubmission.form.settings);
  if (!reviewSettings.is_quiz) return { ok: false, message: "Only quiz submissions can be graded." };
  const reviewQuestions = parseIntercessionFormQuestions(currentSubmission.questionSnapshot ?? currentSubmission.form.questions);

  let grades: Array<{ questionIndex: number; correct: boolean; points: number; earnedPoints: number }> = [];
  try {
    const parsed = JSON.parse(gradesRaw) as unknown;
    if (Array.isArray(parsed)) {
      grades = parsed
        .map((item) => {
          if (!item || typeof item !== "object") return null;
          const record = item as Record<string, unknown>;
          const questionIndex = Number(record.questionIndex);
          const question = reviewQuestions[questionIndex];
          if (!question || !isIntercessionAnswerable(question.type) || question.type === "file_upload" || question.points <= 0) return null;
          const requestedEarnedPoints = Number(record.earnedPoints);
          const earnedPoints = Number.isFinite(requestedEarnedPoints)
            ? Math.min(question.points, Math.max(0, Math.round(requestedEarnedPoints * 100) / 100))
            : Boolean(record.correct) ? question.points : 0;
          return {
            questionIndex,
            correct: earnedPoints >= question.points,
            points: question.points,
            earnedPoints,
          };
        })
        .filter((item): item is { questionIndex: number; correct: boolean; points: number; earnedPoints: number } =>
          item !== null && Number.isInteger(item.questionIndex),
        );
    }
  } catch {
    return { ok: false, message: "Invalid review data." };
  }

  if (grades.length === 0) {
    return { ok: false, message: "Tick at least one answer before saving review." };
  }

  const totalPoints = grades.reduce((sum, grade) => sum + grade.points, 0);
  const earnedPoints = grades.reduce((sum, grade) => sum + grade.earnedPoints, 0);
  const score = totalPoints > 0 ? Math.round((earnedPoints / totalPoints) * 1000) / 10 : null;

  const submission = await prisma.formSubmission.update({
    where: { id: submissionId },
    data: {
      manualGrades: grades,
      score,
      reviewedAt: new Date(),
      reviewedBy: reviewer.id,
    },
    select: { formId: true },
  });

  revalidatePath("/admin/forms");
  revalidatePath(`/admin/forms/${submission.formId}/submissions`);
  await logIntercessionActivity(reviewer.id, "intercession.response.reviewed", { formId: submission.formId, submissionId, score });

  return { ok: true, message: "Manual review saved." };
}

export async function setSubmissionRelease(submissionId: number, release: boolean) {
  await requirePermission("intercession", "view-results", "/admin/forms");

  if (!Number.isInteger(submissionId) || submissionId <= 0) {
    return { ok: false, message: "Invalid submission." };
  }

  const existing = await prisma.formSubmission.findUnique({ where: { id: submissionId }, select: { deletedAt: true } });
  if (!existing) return { ok: false, message: "Submission not found." };
  if (existing.deletedAt) return { ok: false, message: "Restore this submission before changing its result visibility." };

  const submission = await prisma.formSubmission.update({
    where: { id: submissionId },
    data: {
      isReleased: release,
      releasedAt: release ? new Date() : null,
    },
    select: { formId: true, userId: true, form: { select: { title: true, settings: true } } },
  });

  const settings = parseIntercessionFormSettings(submission.form.settings);
  if (release && submission.userId && settings.notify_user_on_review) {
    await notifyUsers({
      userIds: [submission.userId], type: "form", title: "Form response reviewed",
      message: `Your response to ${intercessionRichTextToPlainText(submission.form.title)} is ready.`,
      link: "/admin/forms?section=results", sourceType: "form_submission", sourceId: submissionId,
      dedupeKey: `form-submission:${submissionId}:reviewed`,
    });
  }

  revalidatePath("/admin/forms");
  revalidatePath(`/admin/forms/${submission.formId}/submissions`);

  return { ok: true, message: release ? "Submission released." : "Submission hidden." };
}

export async function setAllSubmissionRelease(formId: number, release: boolean) {
  await requirePermission("intercession", "view-results", "/admin/forms");

  if (!Number.isInteger(formId) || formId <= 0) {
    return { ok: false, message: "Invalid form." };
  }

  const form = await prisma.spiritualForm.findUnique({ where: { id: formId }, select: { title: true, settings: true } });
  if (!form) return { ok: false, message: "Form not found." };
  const notify = release && parseIntercessionFormSettings(form.settings).notify_user_on_review;
  const recipients = notify ? await prisma.formSubmission.findMany({ where: { formId, deletedAt: null, score: { not: null }, isReleased: false, userId: { not: null } }, select: { id: true, userId: true } }) : [];
  await prisma.formSubmission.updateMany({
    where: { formId, deletedAt: null, score: { not: null }, ...(release ? { isReleased: false } : { isReleased: true }) },
    data: {
      isReleased: release,
      releasedAt: release ? new Date() : null,
    },
  });

  if (notify) {
    for (const submission of recipients) {
      if (!submission.userId) continue;
      await notifyUsers({
        userIds: [submission.userId], type: "form", title: "Form response reviewed",
        message: `Your response to ${intercessionRichTextToPlainText(form.title)} is ready.`,
        link: "/admin/forms?section=results", sourceType: "form_submission", sourceId: submission.id,
        dedupeKey: `form-submission:${submission.id}:reviewed`,
      });
    }
  }

  revalidatePath("/admin/forms");
  revalidatePath(`/admin/forms/${formId}/submissions`);

  return { ok: true, message: release ? "Pending submissions released." : "Released submissions hidden." };
}

export async function deleteFormSubmission(submissionId: number) {
  const user = await requirePermission("intercession", "delete-forms", "/admin/forms");

  if (!Number.isInteger(submissionId) || submissionId <= 0) {
    return { ok: false, message: "Invalid submission." };
  }

  const existing = await prisma.formSubmission.findUnique({ where: { id: submissionId }, select: { formId: true, deletedAt: true } });
  if (!existing) return { ok: false, message: "Submission not found." };
  if (existing.deletedAt) return { ok: false, message: "Submission is already in trash." };
  await prisma.formSubmission.update({ where: { id: submissionId }, data: { deletedAt: new Date(), deletedBy: user.id } });
  const submission = existing;
  await logIntercessionActivity(user.id, "intercession.response.trashed", { formId: submission.formId, submissionId });

  revalidatePath("/admin/forms");
  revalidatePath(`/admin/forms/${submission.formId}/submissions`);

  return { ok: true, message: "Submission moved to trash. It can be restored." };
}

export async function restoreFormSubmission(submissionId: number) {
  const user = await requirePermission("intercession", "delete-forms", "/admin/forms");
  if (!Number.isInteger(submissionId) || submissionId <= 0) return { ok: false, message: "Invalid submission." };
  const submission = await prisma.formSubmission.findUnique({ where: { id: submissionId }, select: { formId: true, deletedAt: true } });
  if (!submission) return { ok: false, message: "Submission not found." };
  if (!submission.deletedAt) return { ok: false, message: "Submission is not in trash." };
  await prisma.formSubmission.update({ where: { id: submissionId }, data: { deletedAt: null, deletedBy: null } });
  await logIntercessionActivity(user.id, "intercession.response.restored", { formId: submission.formId, submissionId });
  revalidatePath("/admin/forms");
  revalidatePath(`/admin/forms/${submission.formId}/submissions`);
  return { ok: true, message: "Submission restored." };
}

export async function permanentlyDeleteFormSubmission(submissionId: number) {
  const user = await requirePermission("intercession", "delete-forms", "/admin/forms");
  if (!Number.isInteger(submissionId) || submissionId <= 0) return { ok: false, message: "Invalid submission." };
  const result = await prisma.$transaction(async (tx) => {
    const submission = await tx.formSubmission.findUnique({ where: { id: submissionId }, select: { formId: true, answers: true, deletedAt: true } });
    if (!submission) return { ok: false as const, message: "Submission not found." };
    if (!submission.deletedAt) return { ok: false as const, message: "Move the submission to trash before deleting it permanently." };
    await tx.membershipCommitment.deleteMany({ where: { submissionId } });
    await tx.formSubmission.delete({ where: { id: submissionId } });
    return { ok: true as const, submission };
  });
  if (!result.ok) return result;
  await Promise.all(responseFilePaths(result.submission.answers).map(deleteResponseFile));
  await logIntercessionActivity(user.id, "intercession.response.deleted-permanently", { formId: result.submission.formId, submissionId });
  revalidatePath("/admin/forms");
  revalidatePath(`/admin/forms/${result.submission.formId}/submissions`);
  return { ok: true, message: "Submission permanently deleted." };
}

export async function deleteMembershipCommitment(commitmentId: number) {
  const user = await requirePermission("intercession", "delete-forms", "/admin/forms");
  if (!Number.isInteger(commitmentId) || commitmentId <= 0) return { ok: false, message: "Invalid commitment record." };
  const result = await prisma.$transaction(async (tx) => {
    const commitment = await tx.membershipCommitment.findUnique({ where: { id: commitmentId }, select: { id: true, formId: true, submissionId: true, year: true, snapshot: true } });
    if (!commitment) return { ok: false as const, message: "Commitment record not found." };
    const submission = commitment.submissionId
      ? await tx.formSubmission.findUnique({ where: { id: commitment.submissionId }, select: { id: true, answers: true } })
      : null;
    await tx.membershipCommitment.delete({ where: { id: commitment.id } });
    if (submission) await tx.formSubmission.delete({ where: { id: submission.id } });
    return { ok: true as const, commitment, submission };
  });
  if (!result.ok) return result;
  if (result.submission) await Promise.all(responseFilePaths(result.submission.answers).map(deleteResponseFile));
  const snapshot = result.commitment.snapshot as unknown as CommitmentSnapshot;
  await logIntercessionActivity(user.id, "membership.commitment.deleted", { commitmentId, formId: result.commitment.formId, submissionId: result.commitment.submissionId, year: result.commitment.year, memberName: snapshot.memberName ?? "" });
  revalidatePath("/admin/forms");
  revalidatePath("/admin/forms/commitments");
  revalidatePath(`/admin/forms/${result.commitment.formId}/submissions`);
  return { ok: true, message: "Commitment record permanently deleted." };
}

export async function bulkUpdateFormSubmissions(formId: number, submissionIds: number[], action: "release" | "hide" | "reviewed" | "trash" | "restore") {
  const user = action === "trash" || action === "restore"
    ? await requirePermission("intercession", "delete-forms", "/admin/forms")
    : await requirePermission("intercession", "view-results", "/admin/forms");
  const ids = [...new Set(submissionIds.filter((id) => Number.isInteger(id) && id > 0))].slice(0, 500);
  if (!Number.isInteger(formId) || formId <= 0 || ids.length === 0) return { ok: false, message: "Select at least one valid submission." };
  const now = new Date();
  const data = action === "release" ? { isReleased: true, releasedAt: now }
    : action === "hide" ? { isReleased: false, releasedAt: null }
      : action === "reviewed" ? { reviewedAt: now, reviewedBy: user.id }
        : action === "trash" ? { deletedAt: now, deletedBy: user.id }
          : { deletedAt: null, deletedBy: null };
  const deletionScope = action === "restore" ? { deletedAt: { not: null } } : { deletedAt: null };
  const result = await prisma.formSubmission.updateMany({ where: { formId, id: { in: ids }, ...deletionScope }, data });
  await logIntercessionActivity(user.id, `intercession.responses.${action}`, { formId, submissionIds: ids, affected: result.count });
  revalidatePath("/admin/forms");
  revalidatePath(`/admin/forms/${formId}/submissions`);
  return { ok: true, message: `${result.count} submission${result.count === 1 ? "" : "s"} updated.` };
}

export async function setFormAcceptingResponses(formId: number, accepting: boolean) {
  const user = await requireAnyPermission("intercession", ["edit-forms", "manage-forms"], "/admin/forms");
  const form = await prisma.spiritualForm.findUnique({ where: { id: formId }, select: { settings: true } });
  if (!form) return { ok: false, message: "Form not found." };
  const settings = (form.settings as Record<string, unknown> | null) ?? {};
  await prisma.spiritualForm.update({ where: { id: formId }, data: { settings: { ...settings, accepting_responses: accepting } } });
  await logIntercessionActivity(user.id, accepting ? "intercession.form.responses-opened" : "intercession.form.responses-closed", { formId });
  revalidateSpiritualFormPaths(formId);
  return { ok: true, message: accepting ? "The form is accepting responses." : "Responses paused." };
}

export async function updateFormResponsePreferences(formId: number, formData: FormData) {
  const user = await requireAnyPermission("intercession", ["edit-forms", "manage-forms"], "/admin/forms");
  const form = await prisma.spiritualForm.findUnique({ where: { id: formId }, select: { settings: true } });
  if (!form) return { ok: false, message: "Form not found." };
  const settings = (form.settings as Record<string, unknown> | null) ?? {};
  const responseEditHours = Math.min(720, Math.max(1, Number(formData.get("responseEditHours")) || 24));
  const next = {
    ...settings,
    notify_on_submit: readBoolean(formData, "notifyOnSubmit"),
    send_response_receipt: readBoolean(formData, "sendResponseReceipt"),
    allow_response_editing: !parseCommitmentSettings(settings.commitment) && readBoolean(formData, "allowResponseEditing"),
    response_edit_hours: responseEditHours,
    response_closed_message: (readString(formData, "responseClosedMessage") ?? "This form is no longer accepting responses.").slice(0, 500),
  };
  await prisma.spiritualForm.update({ where: { id: formId }, data: { settings: next } });
  await logIntercessionActivity(user.id, "intercession.form.response-preferences-updated", { formId });
  revalidateSpiritualFormPaths(formId);
  return { ok: true, message: "Response preferences saved." };
}

export async function sendFormResponseReminders(formId: number) {
  const user = await requireAnyPermission("intercession", ["manage-forms", "edit-forms"], "/admin/forms");
  const form = await prisma.spiritualForm.findUnique({ where: { id: formId }, select: { title: true, submissions: { where: { deletedAt: null, userId: { not: null } }, select: { userId: true } } } });
  if (!form) return { ok: false, message: "Form not found." };
  const submitted = new Set(form.submissions.flatMap((submission) => submission.userId ?? []));
  const recipients = (await userIdsWithPermission("intercession", "submit-forms")).filter((id) => !submitted.has(id));
  if (!recipients.length) return { ok: true, message: "Everyone has already responded." };
  await notifyUsers({
    userIds: recipients, type: "form", title: "Form response reminder",
    message: `Please complete ${intercessionRichTextToPlainText(form.title)}.`, link: `/admin/forms/${formId}/take`,
    sourceType: "spiritual_form", sourceId: formId, dedupeKey: `form:${formId}:reminder:${kigaliDateKey()}`,
  });
  await logIntercessionActivity(user.id, "intercession.form.reminders-sent", { formId, recipientCount: recipients.length });
  return { ok: true, message: `Reminder sent to ${recipients.length} member${recipients.length === 1 ? "" : "s"}.` };
}

export async function createFormSummaryShare(formId: number, expiresInDays: number, questionIds: string[] = []) {
  const user = await requireAnyPermission("intercession", ["view-submissions", "view-results"], "/admin/forms");
  const form = await prisma.spiritualForm.findUnique({ where: { id: formId }, select: { id: true } });
  if (!form) return { ok: false, message: "Form not found." };
  const token = newFormToken();
  const days = Math.min(90, Math.max(1, Math.round(expiresInDays) || 7));
  const selectedQuestionIds = [...new Set(questionIds.filter((value) => typeof value === "string" && value.length > 0 && value.length <= 200))].slice(0, 100);
  const share = await prisma.formSummaryShare.create({ data: { formId, tokenHash: formTokenHash(token), createdBy: user.id, expiresAt: new Date(Date.now() + days * 86_400_000), hideIdentity: true, questionIds: selectedQuestionIds as Prisma.InputJsonValue } });
  await logIntercessionActivity(user.id, "intercession.form.summary-shared", { formId, shareId: share.id, expiresInDays: days, questionCount: selectedQuestionIds.length });
  revalidatePath(`/admin/forms/${formId}/submissions`);
  return { ok: true, message: "Secure summary link created.", url: `/forms/results/${token}`, shareId: share.id };
}

export async function revokeFormSummaryShare(shareId: number) {
  const user = await requireAnyPermission("intercession", ["view-submissions", "view-results"], "/admin/forms");
  const share = await prisma.formSummaryShare.findUnique({ where: { id: shareId }, select: { formId: true, revokedAt: true } });
  if (!share) return { ok: false, message: "Summary link not found." };
  if (!share.revokedAt) await prisma.formSummaryShare.update({ where: { id: shareId }, data: { revokedAt: new Date() } });
  await logIntercessionActivity(user.id, "intercession.form.summary-share-revoked", { formId: share.formId, shareId });
  revalidatePath(`/admin/forms/${share.formId}/submissions`);
  return { ok: true, message: "Summary link revoked." };
}
