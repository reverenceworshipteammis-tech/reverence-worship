import { databaseDate, databaseDateKey, kigaliDateKey } from "./calendar-date";

export function disciplinePeriod(period: { enabled: boolean; from: string; to: string }, today = kigaliDateKey()) {
  if (period.enabled) return { from: period.from, to: period.to };
  const from = `${today.slice(0, 7)}-01`;
  const end = databaseDate(from);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  return { from, to: databaseDateKey(end) };
}

export function groupDisciplineRecords<T extends { title: string; type: string | null }>(
  records: T[],
  dateOf: (record: T) => string,
) {
  const groups = new Map<string, { key: string; date: string; title: string; records: T[]; good: number }>();
  for (const record of records) {
    const date = dateOf(record);
    const key = `${date}__${record.title}`;
    let group = groups.get(key);
    if (!group) {
      group = { key, date, title: record.title, records: [], good: 0 };
      groups.set(key, group);
    }
    group.records.push(record);
    if (record.type === "positive") group.good++;
  }
  return Array.from(groups.values(), (group) => ({
    ...group,
    bad: group.records.length - group.good,
    percent: Math.round((group.good / group.records.length) * 100),
  }));
}
