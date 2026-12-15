import assert from "node:assert/strict";
import test from "node:test";
import { parseFinanceReportRecipients, previousMonthFinanceReportPeriod } from "../src/lib/monthly-finance-report-rules";

test("monthly finance report period covers the previous month during the first seven days", () => {
  assert.deepEqual(previousMonthFinanceReportPeriod("2026-12-01"), {
    key: "2026-11", year: 2026, month: 11, from: "2026-11-01", to: "2026-11-30",
  });
  assert.deepEqual(previousMonthFinanceReportPeriod("2027-01-02"), {
    key: "2026-12", year: 2026, month: 12, from: "2026-12-01", to: "2026-12-31",
  });
});

test("monthly finance report period handles leap years and rejects late or invalid dates", () => {
  assert.deepEqual(previousMonthFinanceReportPeriod("2024-03-07"), {
    key: "2024-02", year: 2024, month: 2, from: "2024-02-01", to: "2024-02-29",
  });
  assert.equal(previousMonthFinanceReportPeriod("2026-12-08"), null);
  assert.equal(previousMonthFinanceReportPeriod("2026-02-30"), null);
});

test("finance report recipients are normalized, deduplicated, and validated", () => {
  assert.deepEqual(parseFinanceReportRecipients("Finance@example.org, accounts@example.org finance@example.org"), [
    "finance@example.org", "accounts@example.org",
  ]);
  assert.throws(() => parseFinanceReportRecipients("invalid-address"), /valid email addresses/);
  assert.throws(() => parseFinanceReportRecipients(Array.from({ length: 11 }, (_, index) => `person${index}@example.org`).join(",")), /no more than 10/);
});
