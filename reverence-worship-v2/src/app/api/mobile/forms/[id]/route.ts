import { NextResponse } from "next/server";
import { isTransientDatabaseError, withDatabaseRetry } from "@/lib/database-retry";
import {
  intercessionFormAvailability,
  parseIntercessionFormQuestions,
  parseIntercessionFormSettings,
} from "@/lib/intercession-form-domain";
import { executeSpiritualFormSubmission } from "@/lib/intercession-form-submit";
import { commitmentProfileValues } from "@/lib/membership-commitment";
import { hasPermission } from "@/lib/mobile-access";
import { mobileAdminPermission } from "@/lib/mobile-admin";
import { getMobileUserPermissions, mobileSession } from "@/lib/mobile-auth";
import { prisma } from "@/lib/prisma";

async function loadMobileMember(request: Request) {
  const session = mobileSession(request);
  if (!session) return null;

  return withDatabaseRetry(() => prisma.user.findFirst({
    where: { id: session.userId, status: "active", sessionVersion: session.sessionVersion },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      gender: true,
      dateOfBirth: true,
      maritalStatus: true,
      membershipType: true,
      occupation: true,
      highestEducationLevel: true,
      educationFieldOfStudy: true,
      province: true,
      district: true,
      sector: true,
      cell: true,
      village: true,
      roles: { select: { roleId: true, role: { select: { name: true } } } },
    },
  }));
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const formId = Number(id);
  if (!Number.isInteger(formId) || formId <= 0) {
    return NextResponse.json({ message: "Form not found." }, { status: 404 });
  }

  try {
    const user = await loadMobileMember(request);
    if (!user) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });

    const { permissions } = await getMobileUserPermissions(user.id, user.roles);
    if (!hasPermission(permissions, "intercession", "submit-forms")) {
      return NextResponse.json({ message: "You do not have permission to open forms." }, { status: 403 });
    }

    const editMode = new URL(request.url).searchParams.get("edit") === "1";
    const editor = editMode ? await mobileAdminPermission(request, "intercession", "edit-forms") : null;
    if (editMode && !editor) return NextResponse.json({ message: "You do not have permission to edit forms." }, { status: 403 });

    const form = await withDatabaseRetry(() => prisma.spiritualForm.findUnique({
      where: { id: formId },
      select: {
        id: true,
        title: true,
        description: true,
        questions: true,
        settings: true,
        isActive: true,
        version: true,
        _count: { select: { submissions: { where: { deletedAt: null } } } },
      },
    }));
    if (!form) {
      return NextResponse.json({ message: "Form not found." }, { status: 404 });
    }

    const formSettings = parseIntercessionFormSettings(form.settings);
    const acceptedCommitment = formSettings.commitment && formSettings.limit_one_response
      ? await withDatabaseRetry(() => prisma.membershipCommitment.findFirst({
          where: { userId: user.id, year: formSettings.commitment!.year },
          select: { id: true },
        }))
      : null;

    const commitmentIneligible = Boolean(
      formSettings.commitment
      && !acceptedCommitment
      && (!user.membershipType || !formSettings.commitment.membershipTypes.includes(user.membershipType as never)),
    );

    const availability = intercessionFormAvailability(formSettings, form.isActive, form._count.submissions);
    const existingSubmission = formSettings.limit_one_response
      ? await withDatabaseRetry(() => prisma.formSubmission.findFirst({
          where: { formId, userId: user.id, deletedAt: null },
          select: { id: true },
        }))
      : null;

    const sanitizedQuestions = parseIntercessionFormQuestions(form.questions).map((question) => ({
      id: question.id,
      type: question.type,
      label: question.label,
      description: question.description,
      required: question.required,
      options: question.options,
      rows: question.rows,
      columns: question.columns,
      min: question.min,
      max: question.max,
      images: question.images,
      condition: question.condition,
      membershipTypeMapping: question.membershipTypeMapping,
      ...(editMode ? { correctAnswer: question.correctAnswer, correctAnswers: question.correctAnswers, points: question.points } : {}),
    }));

    return NextResponse.json({
      form: {
        id: form.id,
        title: form.title,
        description: form.description,
        version: form.version,
      },
      questions: sanitizedQuestions,
      settings: formSettings,
      already_submitted: Boolean(existingSubmission || acceptedCommitment),
      submission_id: existingSubmission?.id ?? null,
      availability,
      commitment_ineligible: commitmentIneligible,
      member_profile: formSettings.commitment ? commitmentProfileValues(user) : null,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Mobile form detail failed.", error);
    return NextResponse.json({ message: "Unable to load this form." }, { status: 503 });
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const formId = Number(id);
  if (!Number.isInteger(formId) || formId <= 0) {
    return NextResponse.json({ ok: false, message: "Form not found." }, { status: 404 });
  }

  try {
    const user = await loadMobileMember(request);
    if (!user) return NextResponse.json({ ok: false, message: "Sign-in is required." }, { status: 401 });

    const { permissions } = await getMobileUserPermissions(user.id, user.roles);
    const canSubmit = hasPermission(permissions, "intercession", "submit-forms");
    const formData = await request.formData();

    const result = await executeSpiritualFormSubmission(formId, formData, async (requireLogin) => {
      if (requireLogin && !canSubmit) return null;
      return { id: user.id, name: user.name };
    });

    if (!result.ok) {
      return NextResponse.json(result, { status: 400 });
    }
    return NextResponse.json(result);
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Mobile form submission failed.", error);
    return NextResponse.json({ ok: false, message: "Unable to submit this form right now." }, { status: 503 });
  }
}
