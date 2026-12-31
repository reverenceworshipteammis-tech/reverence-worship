import { NextResponse } from "next/server";
import { mobileAdminPermission } from "@/lib/mobile-admin";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const user = await mobileAdminPermission(
    request,
    "social-fellowship",
    "view",
  );
  if (!user)
    return NextResponse.json(
      { message: "You do not have permission to view social fellowship." },
      { status: 403 },
    );
  const year =
    Number(new URL(request.url).searchParams.get("year")) ||
    new Date().getFullYear();
  const [families, plans] = await Promise.all([
    prisma.family.findMany({
      where: { year },
      orderBy: { name: "asc" },
      include: {
        parent: { select: { name: true } },
        members: {
          where: { status: "active" },
          include: { user: { select: { id: true, name: true, phone: true } } },
        },
      },
    }),
    prisma.actionPlan.findMany({
      where: { department: "social-fellowship", year },
      orderBy: { dueDate: "asc" },
      include: { tasks: true },
    }),
  ]);
  return NextResponse.json({
    year,
    plans: plans.map((plan) => ({
      id: plan.id,
      title: plan.title,
      description: plan.description,
      status: plan.status,
      progress: plan.progress,
      dueDate: plan.dueDate.toISOString(),
      tasks: plan.tasks.length,
    })),
    families: families.map((family) => ({
      id: family.id,
      name: family.name,
      parent: family.parent?.name ?? family.parentName,
      description: family.description,
      motto: family.motto,
      createdAt: family.createdAt.toISOString(),
      membersCount: family.members.length,
      members: family.members.map((member) => ({
        id: member.user.id,
        name: member.user.name,
        phone: member.user.phone,
        role: member.role,
      })),
    })),
  });
}
