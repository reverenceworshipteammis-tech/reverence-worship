import assert from "node:assert/strict";
import test from "node:test";
import { disciplinePeriod, groupDisciplineRecords } from "../src/lib/discipline-history";

test("discipline history uses the configured period or the current Kigali month", () => {
  const range = { from: "2026-11-01", to: "2027-10-31" };
  assert.deepEqual(disciplinePeriod({ ...range, enabled: true }), range);
  assert.deepEqual(disciplinePeriod({ ...range, enabled: false }, "2028-02-12"), {
    from: "2028-02-01", to: "2028-02-29",
  });
});

test("session totals include all members and resolved warnings, grouped by date and title", () => {
  function session(date: string, title: string, good: number, bad: number) {
    return Array.from({ length: good + bad }, (_, i) => ({
      date, title, type: i < good ? "positive" : "warning", status: i < good ? "active" : "resolved",
    }));
  }
  const groups = groupDisciplineRecords([
    ...session("2026-11-28", "Discipline Session", 50, 0),
    ...session("2026-11-22", "Sunday", 44, 4),
    ...session("2026-11-07", "Practice", 46, 0),
    ...session("2026-11-07", "Sunday", 0, 1),
  ], (row) => row.date);
  assert.deepEqual(groups.map(({ good, bad, percent }) => [good, bad, percent]), [
    [50, 0, 100], [44, 4, 92], [46, 0, 100], [0, 1, 0],
  ]);
  assert.deepEqual(groupDisciplineRecords([], () => ""), []);
});
