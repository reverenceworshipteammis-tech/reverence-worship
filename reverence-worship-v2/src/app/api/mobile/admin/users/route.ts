import { NextResponse } from "next/server";
import { mobileAdminPermission } from "@/lib/mobile-admin";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const actor = await mobileAdminPermission(request, "users", "view");
  if (!actor) return NextResponse.json({ message: "You do not have permission to manage users." }, { status: 403 });
  const users = await prisma.user.findMany({ orderBy: [{ status: "asc" }, { name: "asc" }], take: 200, select: { id: true, name: true, email: true, status: true, roles: { select: { role: { select: { displayName: true, name: true } } } } } });
  return NextResponse.json({ users: users.map((user) => ({ id: user.id, name: user.name, email: user.email, status: user.status, roles: user.roles.map(({ role }) => role.displayName || role.name) })) }, { headers: { "Cache-Control": "no-store" } });
}
