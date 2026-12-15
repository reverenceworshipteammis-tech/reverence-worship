export type FinanceReportPeriod = {
  key: string;
  year: number;
  month: number;
  from: string;
  to: string;
};

export function previousMonthFinanceReportPeriod(currentDate: string): FinanceReportPeriod | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(currentDate);
  if (!match) return null;
  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day || day > 7) return null;

  const previousMonth = new Date(Date.UTC(year, month - 2, 1));
  const reportYear = previousMonth.getUTCFullYear();
  const reportMonth = previousMonth.getUTCMonth() + 1;
  const lastDay = new Date(Date.UTC(reportYear, reportMonth, 0)).getUTCDate();
  const key = `${reportYear}-${String(reportMonth).padStart(2, "0")}`;
  return { key, year: reportYear, month: reportMonth, from: `${key}-01`, to: `${key}-${String(lastDay).padStart(2, "0")}` };
}

export function parseFinanceReportRecipients(value: string): string[] {
  const recipients = [...new Set(value.split(/[\s,;]+/).map((item) => item.trim()).filter(Boolean).map((email) => email.toLowerCase()))];
  if (recipients.length > 10) throw new Error("Enter no more than 10 finance report email addresses.");
  const emailPattern = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
  const invalid = recipients.filter((email) => !emailPattern.test(email));
  if (invalid.length) throw new Error(`Enter valid email addresses for finance reports: ${invalid.join(", ")}.`);
  return recipients;
}
