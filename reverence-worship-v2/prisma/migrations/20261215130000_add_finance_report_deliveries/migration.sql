CREATE TABLE "finance_report_deliveries" (
  "id" SERIAL NOT NULL,
  "period" VARCHAR(7) NOT NULL,
  "recipient" TEXT NOT NULL,
  "status" VARCHAR(20) NOT NULL DEFAULT 'processing',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "last_error" TEXT,
  "attempted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "sent_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "finance_report_deliveries_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "finance_report_deliveries_period_key" ON "finance_report_deliveries"("period");
CREATE INDEX "finance_report_deliveries_status_attempted_at_idx" ON "finance_report_deliveries"("status", "attempted_at");
