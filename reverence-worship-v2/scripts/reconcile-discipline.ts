import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { prisma } from "../src/lib/prisma";
import { databaseDate, databaseDateKey, kigaliDateKey } from "../src/lib/calendar-date";
import { communicationWarning } from "../src/lib/discipline-attendance";
import { excludeSuperAdminUserWhere } from "../src/lib/system-account-rules";

// Run with node --env-file=.env --import tsx scripts/reconcile-discipline.ts
// Supply --apply and a private backup directory to commit the changes.
async function reconcile(apply: boolean, directory?: string) {
  await prisma.$transaction(async (tx) => {
    const sessions = await tx.disciplineSession.findMany();
    const attendance = await tx.attendanceSession.findMany({ where: { isCompleted: true } });
    const records = await tx.disciplineRecord.findMany();
    const missed = await tx.attendanceRecord.findMany({
      where: { communicated: false, user: excludeSuperAdminUserWhere() },
      select: { userId: true, sessionDate: true, sessionType: true,
        user: { select: { includeInDiscipline: true, status: true } } },
    });
    const links = [];
    const edits = [];
    const additions = [];
    let matched = 0, excluded = 0, correct = 0;
    for (const session of sessions) {
      const { sessionDate, title, attendanceSessionType } = session;
      const date = databaseDateKey(sessionDate);
      const matches = attendance.filter(a => databaseDateKey(a.sessionDate) === date &&
        (attendanceSessionType === null || a.sessionType === attendanceSessionType));
      if (matches.length !== 1) continue;
      matched++;
      const sessionType = matches[0].sessionType;
      if (attendanceSessionType === null) links.push({ session, sessionType });
      const existing = records.filter(r => r.title === title && kigaliDateKey(r.createdAt) === date);
      for (const row of missed) {
        if (databaseDateKey(row.sessionDate) !== date || row.sessionType !== sessionType) continue;
        const found = existing.filter(r => r.userId === row.userId);
        if (found.length > 1) throw new Error("Duplicate discipline records require review");
        const before = found[0];
        const { description } = communicationWarning(before?.description);
        const change = { description, points: 0, type: "warning" };
        if (before) {
          if (before.type === change.type && before.points === 0 && before.description === description) correct++;
          else edits.push({ before, change });
        } else if (row.user.includeInDiscipline ?? (row.user.status === "active")) {
          additions.push({ userId: row.userId, title, createdAt: databaseDate(date), ...change });
        } else excluded++;
      }
    }
    console.log({ matched, skipped: sessions.length - matched, links: links.length,
      updates: edits.length, inserts: additions.length, correct, excluded });
    if (!apply || !(links.length + edits.length + additions.length)) return;
    if (!directory) throw new Error("Specify a backup directory");
    mkdirSync(directory, { recursive: true });
    const path = join(directory, "discipline-" + Date.now() + ".json");
    writeFileSync(path, JSON.stringify({ links, edits, additions }), { flag: "wx", mode: 0o600 });
    console.log("Backup", path);
    for (const { session, sessionType } of links) {
      const { sessionDate, title } = session;
      await tx.disciplineSession.update({ where: { sessionDate_title: { sessionDate, title } },
        data: { attendanceSessionType: sessionType } });
    }
    const groups = new Map<string, number[]>();
    for (const { before, change } of edits) {
      const ids = groups.get(change.description) ?? [];
      ids.push(before.id);
      groups.set(change.description, ids);
    }
    for (const [description, ids] of groups) {
      const result = await tx.disciplineRecord.updateMany({ where: { id: { in: ids } },
        data: { type: "warning", points: 0, description } });
      if (result.count !== ids.length) throw new Error("Update count mismatch");
    }
    if (additions.length) {
      const inserted = await tx.disciplineRecord.createManyAndReturn({ data: additions, select: { id: true } });
      writeFileSync(path + ".ids", JSON.stringify(inserted), { flag: "wx", mode: 0o600 });
    }
  }, { isolationLevel: "Serializable", maxWait: 30000, timeout: 120000 });
}

reconcile(process.argv[2] === "--apply", process.argv[3])
  .catch(error => { console.error(error.message); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());

