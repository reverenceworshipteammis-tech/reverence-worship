import { NextResponse } from "next/server";
import { isTransientDatabaseError, withDatabaseRetry } from "@/lib/database-retry";
import { mobileSession } from "@/lib/mobile-auth";
import { prisma } from "@/lib/prisma";

const adminTabs = [
  { key: "announcements", title: "Announcements", page: "announcements", feature: "view", description: "Publish and review ministry messages." },
  { key: "music", title: "Music", page: "music-ministry", feature: "view", description: "Songs, playlists, and worship teams." },
  { key: "intercession", title: "Intercession", page: "intercession", feature: "view", description: "Forms and spiritual ministry work." },
  { key: "finance", title: "Finance", page: "finance", feature: "view", description: "Financial records and approvals." },
] as const;

export async function GET(request: Request) {
  const session = mobileSession(request);
  if (!session) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });

  try {
    const user = await withDatabaseRetry(() => prisma.user.findFirst({
      where: { id: session.userId, status: "active", sessionVersion: session.sessionVersion },
      select: { name: true, roles: { select: { roleId: true, role: { select: { name: true, displayName: true } } } } },
    }));
    if (!user) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });

    const superAdmin = user.roles.some(({ role }) => role.name === "super-admin");
    const roleIds = user.roles.map(({ roleId }) => roleId);
    const permissions = superAdmin ? ["*"] : await withDatabaseRetry(() => prisma.rolePageFeature.findMany({
      where: { roleId: { in: roleIds } },
      select: { page: { select: { name: true } }, feature: { select: { name: true } } },
    })).then((rows) => rows.map((row) => `${row.page.name}.${row.feature.name}`));

    const can = (page: string, feature?: string) => permissions.includes("*") || (feature ? permissions.includes(`${page}.${feature}`) : permissions.some((item) => item.startsWith(`${page}.`)));
    const tabs = adminTabs.filter((tab) => can(tab.page, tab.feature));
    const cards = await withDatabaseRetry(async () => {
      const results: Array<{ key: string; value: number; label: string }> = [];
      if (can("announcements", "view")) results.push({ key: "announcements", value: await prisma.announcement.count({ where: { status: "active" } }), label: "Active announcements" });
      if (can("music-ministry", "view")) results.push({ key: "music", value: await prisma.song.count({ where: { isArchived: false } }), label: "Available songs" });
      if (can("intercession", "view")) results.push({ key: "intercession", value: await prisma.spiritualForm.count({ where: { isActive: true } }), label: "Active forms" });
      if (can("finance", "view")) results.push({ key: "finance", value: await prisma.payment.count({ where: { status: "completed" } }), label: "Completed payments" });
      if (superAdmin) results.unshift({ key: "users", value: await prisma.user.count({ where: { status: "pending" } }), label: "Pending user accounts" });
      return results;
    });

    return NextResponse.json({ admin: superAdmin || tabs.length > 0, name: user.name, roles: user.roles.map(({ role }) => ({ name: role.name, label: role.displayName })), tabs, cards }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Mobile admin dashboard failed.", error);
    return NextResponse.json({ message: "Unable to load the admin dashboard right now." }, { status: 503 });
  }
}
