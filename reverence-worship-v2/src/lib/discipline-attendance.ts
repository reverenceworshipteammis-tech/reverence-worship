export function disciplineRoster(rows: { userId: number; status: string; communicated: boolean }[]) {
  const roster = new Map<number, boolean>();
  for (const row of rows) {
    if (!row.communicated || ["present", "late"].includes(row.status.trim().toLowerCase())) {
      roster.set(row.userId, row.communicated);
    }
  }
  return roster;
}

export const communicationReason = "Did not communicate";
const prefix = communicationReason + " — ";

export function additionalIssue(description?: string | null) {
  const note = description?.trim();
  if (!note || note === "Good" || note === communicationReason) return "";
  const marker = [prefix, communicationReason + " ? "].find((value) => note.startsWith(value));
  return marker ? note.slice(marker.length) : note;
}

export function communicationWarning(description?: string | null) {
  const note = additionalIssue(description);
  return {
    behaviour: "bad" as const,
    points: 0,
    description: note ? prefix + note : communicationReason,
  };
}

export function extraIssues(description?: string | null) {
  return additionalIssue(description).split("\n").filter(Boolean);
}

export function saveIssues(issues: string[]) {
  return communicationWarning(issues.map((value) => value.trim()).filter(Boolean).join("\n")).description;
}
