import { NextResponse } from "next/server";
import { mobileAdminPermission } from "@/lib/mobile-admin";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const actor = await mobileAdminPermission(
    request,
    "intercession",
    "view-reports",
  );
  if (!actor)
    return NextResponse.json(
      { message: "You do not have permission to view reports." },
      { status: 403 },
    );
  const submissions = await prisma.formSubmission.findMany({
    where: { deletedAt: null },
    orderBy: { submittedAt: "desc" },
    select: {
      id: true,
      respondentName: true,
      submittedAt: true,
      score: true,
      form: { select: { id: true, title: true, questions: true } },
      user: { select: { name: true, membershipType: true } },
    },
  });
  return NextResponse.json({
    reports: submissions.map((submission) => ({
      id: submission.id,
      user_name:
        submission.user?.name ||
        submission.respondentName ||
        "Anonymous respondent",
      membership_category: submission.user?.membershipType || "—",
      form_id: submission.form.id,
      form_title: submission.form.title,
      submitted_at: submission.submittedAt.toISOString(),
      score: submission.score,
      status: submission.score === null ? "Partial" : "Completed",
    })),
  });
}
