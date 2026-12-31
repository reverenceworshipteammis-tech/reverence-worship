import { revalidatePath } from "next/cache";
import { isPeriodDateKey } from "@/lib/current-period-rules";
import { disciplinePeriod } from "@/lib/discipline-history";
import { getCurrentPeriod } from "@/lib/current-period";
import { NextResponse } from "next/server";
import { z } from "zod";
import { databaseDate, databaseDateKey, kigaliDateKey, kigaliDayBounds } from "@/lib/calendar-date";
import { isTransientDatabaseError, withDatabaseRetry } from "@/lib/database-retry";
import { hasPermission } from "@/lib/mobile-access";
import { getMobileUserPermissions, mobileSession } from "@/lib/mobile-auth";
import { prisma } from "@/lib/prisma";
import { excludeSuperAdminUserWhere } from "@/lib/system-account-rules";
import { getProbationMonitoringBatch, probationDateSummary } from "@/lib/probation-data";

const attendanceSchema = z.object({
  action: z.enum(["save-attendance", "complete-attendance"]),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  session_type: z.string().trim().min(1).max(120),
  records: z.array(z.object({
    user_id: z.number().int().positive(),
    status: z.enum(["present", "absent", "excused", "late"]).default("present"),
    on_time: z.boolean().optional(),
    communicated: z.boolean().optional(),
    late_minutes: z.number().int().min(0).max(1440).optional(),
    discipline_points: z.number().int().min(-1000).max(1000).optional(),
    notes: z.string().trim().max(1000).optional(),
  })).min(1),
});

const disciplineSchema = z.object({
  action: z.enum(["save-discipline", "complete-discipline"]),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  title: z.string().trim().min(1).max(160),
  attendance_session_type: z.string().trim().min(1).max(120),
  records: z.array(z.object({
    user_id: z.number().int().positive(),
    behaviour: z.enum(["good", "bad"]),
    description: z.string().trim().max(1000).optional(),
    points: z.number().int().min(-1000).max(1000).optional(),
  })).min(1),
});

const deleteSchema = z.object({
  date: z.string().refine(isPeriodDateKey),
  title: z.string().min(1),
  action: z.literal("delete-session"),
  ids: z.array(z.number().int().positive()).min(1),
});

const resolveSchema = z.object({ action: z.literal("resolve-record"), id: z.number().int().positive(), notes: z.string().trim().max(2000).optional() });
const settingsSchema = z.object({
  action: z.literal("save-settings"),
  members: z.array(z.object({ id: z.number().int().positive(), include_in_attendance: z.boolean().optional(), include_in_discipline: z.boolean().optional(), allow_permission_requests: z.boolean().optional() })).max(1000),
});

async function actor(request: Request) {
  const session = mobileSession(request);
  if (!session) return null;
  const user = await withDatabaseRetry(() => prisma.user.findFirst({
    where: { id: session.userId, status: "active", sessionVersion: session.sessionVersion },
    select: { id: true, roles: { select: { roleId: true, role: { select: { name: true } } } } },
  }));
  if (!user) return null;
  const { permissions } = await getMobileUserPermissions(user.id, user.roles);
  return { ...user, permissions };
}

function capabilities(permissions: string[]) {
  return {
    view: hasPermission(permissions, "discipline", "view"),
    mark_attendance: hasPermission(permissions, "discipline", "mark-attendance"),
    complete_attendance: hasPermission(permissions, "discipline", "complete-attendance"),
    record_discipline: hasPermission(permissions, "discipline", "record-discipline"),
    complete_discipline: hasPermission(permissions, "discipline", "complete-discipline"),
    delete_discipline: hasPermission(permissions, "discipline", "delete-discipline"),
    resolve_discipline: hasPermission(permissions, "discipline", "resolve-discipline"),
    manage_action_plans: hasPermission(permissions, "discipline", "manage-action-plans"),
    view_probation: hasPermission(permissions, "probation", "view"),
    settings_attendance: hasPermission(permissions, "discipline", "mark-attendance"),
    settings_discipline: hasPermission(permissions, "discipline", "record-discipline"),
    settings_permissions: hasPermission(permissions, "discipline", "approve-permission-requests"),
  };
}

export async function GET(request: Request) {
  try {
    const user = await actor(request);
    if (!user) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });
    const allowed = capabilities(user.permissions);
    if (!allowed.view) return NextResponse.json({ message: "You do not have access to Discipline." }, { status: 403 });

    const { from, to } = disciplinePeriod(await getCurrentPeriod());
    const [members, attendance, sessions, records, actionPlans, probations, recentPermissions] = await withDatabaseRetry(() => Promise.all([
      prisma.user.findMany({
        where: { status: "active", ...excludeSuperAdminUserWhere(), OR: [{ includeInAttendance: true }, { includeInAttendance: null }] },
        orderBy: { name: "asc" }, select: { id: true, name: true, email: true, includeInAttendance: true, includeInDiscipline: true, allowPermissionRequests: true },
      }),
      prisma.attendanceSession.findMany({ orderBy: [{ sessionDate: "desc" }, { sessionType: "asc" }], take: 24, select: { sessionDate: true, sessionType: true, isCompleted: true } }),
      prisma.disciplineSession.findMany({ where: { sessionDate: { gte: databaseDate(from), lte: databaseDate(to) } }, select: { sessionDate: true, title: true, attendanceSessionType: true, isCompleted: true } }),
      prisma.disciplineRecord.findMany({
        where: { createdAt: { gte: kigaliDayBounds(from).start, lte: kigaliDayBounds(to).end } },
        orderBy: { createdAt: "desc" },
        include: { user: { select: { name: true } }, recorder: { select: { name: true } }, resolver: { select: { name: true } } },
      }),
      allowed.manage_action_plans ? prisma.actionPlan.findMany({ where: { department: "discipline" }, orderBy: { dueDate: "asc" }, take: 30, include: { creator: { select: { name: true } }, tasks: { orderBy: { deadline: "asc" }, select: { id: true, taskName: true, activity: true, targetMilestone: true, estimatedBudget: true, startDate: true, deadline: true, priority: true, progress: true, status: true } } } }) : Promise.resolve([]),
      allowed.view_probation ? prisma.probation.findMany({ where: { state: { in: ["active", "extended"] } }, orderBy: { currentExpectedEndDate: "asc" }, take: 30, include: { member: { select: { name: true } }, assignedAdmin: { select: { name: true } } } }) : Promise.resolve([]),
      prisma.permissionRequest.findMany({ orderBy: { createdAt: "desc" }, take: 5, select: { id: true, type: true, reason: true, status: true, createdAt: true, user: { select: { name: true } } } }),
    ]));
    const attendanceRows = await withDatabaseRetry(() => prisma.attendanceRecord.findMany({
      where: { OR: attendance.map(({ sessionDate, sessionType }) => ({ sessionDate, sessionType })) },
      orderBy: { user: { name: "asc" } },
      select: { id: true, userId: true, sessionDate: true, sessionType: true, status: true, onTime: true, communicated: true, disciplinePoints: true, lateMinutes: true, notes: true, user: { select: { name: true } } },
    }));

    const probationMonitoring = await getProbationMonitoringBatch(probations);
    return NextResponse.json({
      capabilities: allowed,
      overview: { attendance_rate: attendanceRows.length ? Math.round((attendanceRows.filter((item) => ["present", "late"].includes(item.status.toLowerCase())).length / attendanceRows.length) * 100) : 0, communication_rate: attendanceRows.length ? Math.round((attendanceRows.filter((item) => item.communicated).length / attendanceRows.length) * 100) : 0, discipline_rate: records.length ? Math.round((records.filter((item) => item.type?.toLowerCase() === "positive").length / records.length) * 100) : 0, permission_requests: recentPermissions.length, performance_period: "Current records" },
      recent_permissions: recentPermissions.map((item) => ({ id: item.id, member: item.user.name, type: item.type, reason: item.reason, status: item.status, date: databaseDateKey(item.createdAt) })),
      members: members.map((member) => ({ id: member.id, name: member.name, email: member.email, include_in_attendance: member.includeInAttendance ?? true, include_in_discipline: member.includeInDiscipline ?? true, allow_permission_requests: member.allowPermissionRequests ?? true })),
      attendance: attendance.map((item) => ({ date: databaseDateKey(item.sessionDate), session_type: item.sessionType, completed: item.isCompleted, records: attendanceRows.filter((record) => databaseDateKey(record.sessionDate) === databaseDateKey(item.sessionDate) && record.sessionType === item.sessionType).map((record) => ({ id: record.id, user_id: record.userId, user_name: record.user.name, status: record.status, on_time: record.onTime, communicated: record.communicated, discipline_points: record.disciplinePoints, late_minutes: record.lateMinutes, notes: record.notes })) })),
      sessions: sessions.map((item) => ({ date: databaseDateKey(item.sessionDate), title: item.title, attendance_session_type: item.attendanceSessionType, completed: item.isCompleted })),
      records: records.map((item) => ({ id: item.id, user_id: item.userId, user_name: item.user.name, title: item.title, description: item.description, points: item.points, type: item.type, status: item.status, date: kigaliDateKey(item.createdAt), recorded_by: item.recorder?.name ?? null, resolved_by: item.resolver?.name ?? null, resolved_at: item.resolvedAt?.toISOString() ?? null, resolved_notes: item.resolvedNotes })),
      action_plans: actionPlans.map((item) => ({ id: item.id, title: item.title, description: item.description, start_date: databaseDateKey(item.startDate), due_date: databaseDateKey(item.dueDate), status: item.status, priority: item.priority, progress: item.progress, created_by: item.creator?.name ?? "System", created_at: databaseDateKey(item.createdAt), tasks: item.tasks.map((task) => ({ id: task.id, title: task.activity || task.taskName, milestone: task.targetMilestone, budget: Number(task.estimatedBudget ?? 0), start_date: task.startDate ? databaseDateKey(task.startDate) : null, deadline: task.deadline ? databaseDateKey(task.deadline) : null, priority: task.priority, progress: task.progress, status: task.status })) })),
      probations: probations.map((item) => { const dates = probationDateSummary(item.currentExpectedEndDate); const monitoring = probationMonitoring.get(item.id); return { id: item.id, member: item.member.name, assigned_admin: item.assignedAdmin.name, state: item.state, start_date: databaseDateKey(item.originalStartDate), expected_end_date: databaseDateKey(item.currentExpectedEndDate), days_remaining: dates.daysRemaining, overdue: dates.isOverdue, summary: item.memberVisibleSummary, monitoring: monitoring ? { attendance: monitoring.attendance, communication: monitoring.communication, discipline: monitoring.discipline, permissions: monitoring.permissions, needs_attention: monitoring.needsAttention, attention_reasons: monitoring.attentionReasons } : null }; }),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Mobile discipline load failed.", error);
    return NextResponse.json({ message: "Unable to load Discipline right now." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await actor(request);
    if (!user) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });
    const body = await request.json().catch(() => null);
    const attendance = attendanceSchema.safeParse(body);
    const discipline = disciplineSchema.safeParse(body);
    const allowed = capabilities(user.permissions);

    const deletion = deleteSchema.safeParse(body);
    if (deletion.success) {
      if (!allowed.view || !allowed.delete_discipline) {
        return NextResponse.json({ message: "You cannot delete discipline records." }, { status: 403 });
      }
      const target = deletion.data;
      const { start, end } = kigaliDayBounds(target.date);
      const where = { title: target.title, createdAt: { gte: start, lte: end } };
      const deleted = await prisma.$transaction(async (tx) => {
        const rows = await tx.disciplineRecord.findMany({ where, select: { id: true } });
        const ids = new Set(target.ids);
        if (rows.length !== ids.size || !rows.every((row) => ids.has(row.id))) return false;
        await tx.disciplineRecord.deleteMany({ where: { ...where, id: { in: target.ids } } });
        await tx.disciplineSession.deleteMany({ where: { sessionDate: databaseDate(target.date), title: target.title } });
        return true;
      }, { isolationLevel: "Serializable" });
      if (!deleted) return NextResponse.json({ message: "This session changed. Refresh before deleting." }, { status: 409 });
      revalidatePath("/admin/discipline");
      return NextResponse.json({ ok: true });
    }

    if (attendance.success) {
      const data = attendance.data;
      if (!(data.action === "complete-attendance" ? allowed.complete_attendance : allowed.mark_attendance)) return NextResponse.json({ message: "You do not have permission to manage attendance." }, { status: 403 });
      const date = databaseDate(data.date);
      const userIds = [...new Set(data.records.map((record) => record.user_id))];
      if (userIds.length !== data.records.length) return NextResponse.json({ message: "Each member can appear once in a session." }, { status: 400 });
      const members = await prisma.user.findMany({ where: { id: { in: userIds }, status: "active", ...excludeSuperAdminUserWhere() }, select: { id: true, createdAt: true } });
      if (members.length !== userIds.length || members.some((member) => kigaliDateKey(member.createdAt) > data.date)) return NextResponse.json({ message: "One or more selected members are not eligible for this attendance date." }, { status: 400 });
      const existing = await prisma.attendanceSession.findUnique({ where: { sessionDate_sessionType: { sessionDate: date, sessionType: data.session_type } }, select: { isCompleted: true } });
      if (existing?.isCompleted) return NextResponse.json({ message: "This attendance session is completed and cannot be edited." }, { status: 409 });
      const complete = data.action === "complete-attendance";
      await prisma.$transaction([
        prisma.attendanceSession.upsert({ where: { sessionDate_sessionType: { sessionDate: date, sessionType: data.session_type } }, update: { isCompleted: complete, completedAt: complete ? new Date() : null, completedBy: complete ? user.id : null }, create: { sessionDate: date, sessionType: data.session_type, isCompleted: complete, completedAt: complete ? new Date() : null, completedBy: complete ? user.id : null } }),
        prisma.attendanceRecord.deleteMany({ where: { sessionDate: date, sessionType: data.session_type } }),
        prisma.attendanceRecord.createMany({ data: data.records.map((record) => ({ userId: record.user_id, sessionDate: date, sessionType: data.session_type, status: record.status === "late" ? "present" : record.status, onTime: record.status === "late" ? false : Boolean(record.on_time), communicated: Boolean(record.communicated), disciplinePoints: record.discipline_points ?? 0, lateMinutes: record.late_minutes ?? 0, notes: record.notes || null, markedBy: user.id })) }),
      ]);
      return NextResponse.json({ ok: true, message: complete ? "Attendance session completed." : "Attendance session saved." });
    }

    if (discipline.success) {
      const data = discipline.data;
      if (!(data.action === "complete-discipline" ? allowed.complete_discipline : allowed.record_discipline)) return NextResponse.json({ message: "You do not have permission to record Discipline." }, { status: 403 });
      const date = databaseDate(data.date);
      const attendanceSession = await prisma.attendanceSession.findUnique({ where: { sessionDate_sessionType: { sessionDate: date, sessionType: data.attendance_session_type } }, select: { isCompleted: true } });
      if (!attendanceSession?.isCompleted) return NextResponse.json({ message: "Complete the linked attendance session first." }, { status: 400 });
      const present = await prisma.attendanceRecord.findMany({ where: { sessionDate: date, sessionType: data.attendance_session_type, status: "present" }, select: { userId: true } });
      const presentIds = new Set(present.map((record) => record.userId));
      if (data.records.some((record) => !presentIds.has(record.user_id))) return NextResponse.json({ message: "Discipline records can only be created for members present in the linked attendance session." }, { status: 400 });
      const existing = await prisma.disciplineSession.findUnique({ where: { sessionDate_title: { sessionDate: date, title: data.title } }, select: { isCompleted: true, attendanceSessionType: true } });
      if (existing?.isCompleted) return NextResponse.json({ message: "This discipline session is completed and cannot be edited." }, { status: 409 });
      if (existing?.attendanceSessionType && existing.attendanceSessionType !== data.attendance_session_type) return NextResponse.json({ message: "This title is already linked to another attendance session." }, { status: 409 });
      const complete = data.action === "complete-discipline";
      const dayStart = new Date(`${data.date}T00:00:00.000+02:00`);
      const dayEnd = new Date(`${data.date}T23:59:59.999+02:00`);
      await prisma.$transaction([
        prisma.disciplineSession.upsert({ where: { sessionDate_title: { sessionDate: date, title: data.title } }, update: { attendanceSessionType: data.attendance_session_type, isCompleted: complete, completedAt: complete ? new Date() : null, completedBy: complete ? user.id : null }, create: { sessionDate: date, title: data.title, attendanceSessionType: data.attendance_session_type, isCompleted: complete, completedAt: complete ? new Date() : null, completedBy: complete ? user.id : null } }),
        prisma.disciplineRecord.deleteMany({ where: { title: data.title, createdAt: { gte: dayStart, lte: dayEnd } } }),
        prisma.disciplineRecord.createMany({ data: data.records.map((record) => ({ userId: record.user_id, title: data.title, description: record.description || (record.behaviour === "good" ? "Good" : null), points: record.points ?? (record.behaviour === "good" ? 1 : 0), type: record.behaviour === "good" ? "positive" : "warning", status: "active", recordedBy: user.id, createdAt: date })) }),
      ]);
      return NextResponse.json({ ok: true, message: complete ? "Discipline session completed." : "Discipline session saved." });
    }
    return NextResponse.json({ message: "Invalid Discipline request." }, { status: 400 });
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Mobile discipline save failed.", error);
    return NextResponse.json({ message: "Unable to save Discipline right now." }, { status: 503 });
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await actor(request);
    if (!user) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });
    const raw = await request.json().catch(() => null);
    const settings = settingsSchema.safeParse(raw);
    const allowed = capabilities(user.permissions);
    if (settings.success) {
      const allowedFields = new Set(["id", ...(allowed.settings_attendance ? ["include_in_attendance"] : []), ...(allowed.settings_discipline ? ["include_in_discipline"] : []), ...(allowed.settings_permissions ? ["allow_permission_requests"] : [])]);
      if (allowedFields.size === 1 || settings.data.members.some((member) => Object.keys(member).some((key) => !allowedFields.has(key)))) return NextResponse.json({ message: "You do not have permission to change these settings." }, { status: 403 });
      await prisma.$transaction(settings.data.members.map((member) => prisma.user.updateMany({ where: { id: member.id, ...excludeSuperAdminUserWhere() }, data: { ...(allowed.settings_attendance && member.include_in_attendance !== undefined ? { includeInAttendance: member.include_in_attendance } : {}), ...(allowed.settings_discipline && member.include_in_discipline !== undefined ? { includeInDiscipline: member.include_in_discipline } : {}), ...(allowed.settings_permissions && member.allow_permission_requests !== undefined ? { allowPermissionRequests: member.allow_permission_requests } : {}) } })));
      return NextResponse.json({ ok: true, message: "Member settings saved." });
    }
    if (!allowed.resolve_discipline) return NextResponse.json({ message: "You do not have permission to resolve records." }, { status: 403 });
    const parsed = resolveSchema.safeParse(raw);
    if (!parsed.success) return NextResponse.json({ message: "Choose a valid discipline record." }, { status: 400 });
    await prisma.disciplineRecord.update({ where: { id: parsed.data.id }, data: { status: "resolved", resolvedBy: user.id, resolvedAt: new Date(), resolvedNotes: parsed.data.notes || null } });
    return NextResponse.json({ ok: true, message: "Discipline record resolved." });
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Mobile discipline resolve failed.", error);
    return NextResponse.json({ message: "Unable to resolve the record." }, { status: 503 });
  }
}
