import { NextResponse } from "next/server";
import { z } from "zod";
import { hash } from "bcryptjs";
import { mobileAdminPermission } from "@/lib/mobile-admin";
import { prisma } from "@/lib/prisma";
import { excludeSuperAdminUserWhere } from "@/lib/system-account-rules";

async function userPayload() {
  const users = await prisma.user.findMany({ where: excludeSuperAdminUserWhere(), orderBy: [{ status: "asc" }, { name: "asc" }], take: 500, select: { id: true, name: true, email: true, status: true, gender: true, membershipType: true, roles: { select: { role: { select: { displayName: true, name: true } } } } } });
  const [statusRows, roles] = await Promise.all([
    prisma.user.groupBy({ by: ["status"], _count: { _all: true }, where: excludeSuperAdminUserWhere() }),
    prisma.role.findMany({ where: { name: { not: "super-admin" } }, orderBy: { displayName: "asc" }, select: { id: true, name: true, displayName: true } }),
  ]);
  return { users: users.map((user) => ({ id: user.id, name: user.name, email: user.email, status: user.status, gender: user.gender, membershipType: user.membershipType, roles: user.roles.map(({ role }) => role.displayName || role.name) })), roles, stats: { total: users.length, active: statusRows.find((row) => row.status === "active")?._count._all ?? 0, inactive: statusRows.find((row) => row.status === "inactive")?._count._all ?? 0, pending: statusRows.find((row) => row.status === "pending")?._count._all ?? 0, male: users.filter((user) => user.gender === "male").length, female: users.filter((user) => user.gender === "female").length, permanent: users.filter((user) => user.membershipType === "permanent").length } };
}

export async function GET(request: Request) {
  const actor = await mobileAdminPermission(request, "users", "view");
  if (!actor) return NextResponse.json({ message: "You do not have permission to manage users." }, { status: 403 });
  return NextResponse.json(await userPayload(), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const actor = await mobileAdminPermission(request, "users", "create");
  if (!actor) return NextResponse.json({ message: "You do not have permission to create users." }, { status: 403 });
  const parsed = z.object({ name: z.string().trim().min(2).max(120), email: z.string().email(), status: z.enum(["active", "pending", "inactive"]).default("pending"), roleId: z.number().int().positive().optional() }).safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ message: parsed.error.issues[0]?.message ?? "Invalid user." }, { status: 400 });
  const email = parsed.data.email.toLowerCase();
  if (await prisma.user.findUnique({ where: { email } })) return NextResponse.json({ message: "A user with this email already exists." }, { status: 409 });
  await prisma.user.create({ data: { name: parsed.data.name, email, passwordHash: await hash("ChangeMe123!", 10), status: parsed.data.status, createdById: actor.id, roles: parsed.data.roleId ? { create: { roleId: parsed.data.roleId } } : undefined } });
  return NextResponse.json({ ok: true }, { status: 201 });
}

export async function PATCH(request: Request) {
  const body = await request.json().catch(() => ({}));
  const permission = body.action === "delete" ? "delete" : "change-status";
  const actor = await mobileAdminPermission(request, "users", permission);
  if (!actor) return NextResponse.json({ message: "You do not have permission to update users." }, { status: 403 });
  const id = Number(body.id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ message: "User not found." }, { status: 404 });
  if (body.action === "delete") await prisma.user.delete({ where: { id } });
  else if (["active", "pending", "inactive"].includes(body.status)) await prisma.user.update({ where: { id }, data: { status: body.status } });
  else return NextResponse.json({ message: "Invalid user action." }, { status: 400 });
  return NextResponse.json({ ok: true });
}
