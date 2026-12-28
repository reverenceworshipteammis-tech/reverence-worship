import { NextResponse } from "next/server";
import { isTransientDatabaseError, withDatabaseRetry } from "@/lib/database-retry";
import { hasAnyPermission, hasPermission } from "@/lib/mobile-access";
import { getMobileUserPermissions, mobileSession } from "@/lib/mobile-auth";
import { prisma } from "@/lib/prisma";

const adminTabs = [
  { key: "discipline", title: "Permission Requests", page: "discipline", features: ["view", "approve-permission-requests", "delete-permission-requests"], description: "Review, approve, or reject member permission requests." },
  { key: "announcements", title: "Announcements", page: "announcements", features: ["view", "create"], description: "Publish and review ministry messages." },
  { key: "music", title: "Music", page: "music-ministry", features: ["view"], description: "Songs, playlists, and worship teams." },
  { key: "intercession", title: "Intercession", page: "intercession", features: ["view"], description: "Forms and spiritual ministry work." },
  { key: "finance", title: "Finance", page: "finance", features: ["view"], description: "Financial records and approvals." },
] as const;

export async function GET(request: Request) {
  const session = mobileSession(request);
  if (!session) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });

  try {
    const user = await withDatabaseRetry(() => prisma.user.findFirst({
      where: { id: session.userId, status: "active", sessionVersion: session.sessionVersion },
      select: { id: true, name: true, roles: { select: { roleId: true, role: { select: { name: true, displayName: true } } } } },
    }));
    if (!user) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });

    const superAdmin = user.roles.some(({ role }) => role.name === "super-admin");
    const { permissions, isParent } = await getMobileUserPermissions(user.id, user.roles);

    const tabs = adminTabs
      .filter((tab) => hasAnyPermission(permissions, tab.page, tab.features))
      .map(({ key, title, page, description }) => ({ key, title, page, description }));

    const cards = await withDatabaseRetry(async () => {
      const results: Array<{ key: string; value: number; label: string }> = [];
      if (hasAnyPermission(permissions, "discipline", ["view", "approve-permission-requests"])) {
        results.push({ key: "discipline", value: await prisma.permissionRequest.count({ where: { status: "pending" } }), label: "Pending permission requests" });
      }
      if (hasPermission(permissions, "announcements", "view")) {
        results.push({ key: "announcements", value: await prisma.announcement.count({ where: { status: "active" } }), label: "Active announcements" });
      }
      if (hasPermission(permissions, "music-ministry", "view")) {
        results.push({ key: "music", value: await prisma.song.count({ where: { isArchived: false } }), label: "Available songs" });
      }
      if (hasPermission(permissions, "intercession", "view")) {
        results.push({ key: "intercession", value: await prisma.spiritualForm.count({ where: { isActive: true } }), label: "Active forms" });
      }
      if (hasPermission(permissions, "finance", "view")) {
        results.push({ key: "finance", value: await prisma.payment.count({ where: { status: "completed" } }), label: "Completed payments" });
      }
      if (superAdmin || hasPermission(permissions, "users", "view")) {
        results.unshift({ key: "users", value: await prisma.user.count({ where: { status: "pending" } }), label: "Pending user accounts" });
      }
      return results;
    });

    return NextResponse.json({
      admin: superAdmin || tabs.length > 0,
      name: user.name,
      roles: user.roles.map(({ role }) => ({ name: role.name, label: role.displayName })),
      permissions,
      is_parent: isParent,
      tabs,
      cards,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Mobile admin dashboard failed.", error);
    return NextResponse.json({ message: "Unable to load the admin dashboard right now." }, { status: 503 });
  }
}
