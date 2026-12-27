-- CreateTable
CREATE TABLE "SessionAnalysis" (
    "id" UUID NOT NULL,
    "bookingId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "doctorId" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "summary" TEXT,
    "riskReasons" TEXT,
    "planDraft" TEXT,
    "riskScore" INTEGER,
    "riskLevel" TEXT,
    "thresholdUsed" INTEGER,
    "medicationFlag" BOOLEAN NOT NULL DEFAULT false,
    "failReason" TEXT,
    "reviewDueAt" TIMESTAMPTZ NOT NULL,
    "reviewSummary" TEXT,
    "riskMark" TEXT,
    "reviewedAt" TIMESTAMPTZ,
    "overdueAlertSent" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "SessionAnalysis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "riskThreshold" INTEGER NOT NULL DEFAULT 70,
    "mediumFrom" INTEGER NOT NULL DEFAULT 40,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SessionAnalysis_bookingId_key" ON "SessionAnalysis"("bookingId");

-- CreateIndex
CREATE INDEX "SessionAnalysis_doctorId_status_idx" ON "SessionAnalysis"("doctorId", "status");

-- CreateIndex
CREATE INDEX "SessionAnalysis_status_reviewDueAt_idx" ON "SessionAnalysis"("status", "reviewDueAt");

-- CreateIndex
CREATE INDEX "SessionAnalysis_status_updatedAt_idx" ON "SessionAnalysis"("status", "updatedAt");

-- AddForeignKey
ALTER TABLE "SessionAnalysis" ADD CONSTRAINT "SessionAnalysis_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SessionAnalysis" ADD CONSTRAINT "SessionAnalysis_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SessionAnalysis" ADD CONSTRAINT "SessionAnalysis_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Safety nets: only known values, and AI text always stored encrypted.
ALTER TABLE "SessionAnalysis"
  ADD CONSTRAINT "SessionAnalysis_status_valid" CHECK ("status" IN ('queued', 'processing', 'ready', 'failed', 'reviewed')),
  ADD CONSTRAINT "SessionAnalysis_riskLevel_valid" CHECK ("riskLevel" IS NULL OR "riskLevel" IN ('low', 'medium', 'high')),
  ADD CONSTRAINT "SessionAnalysis_riskScore_range" CHECK ("riskScore" IS NULL OR "riskScore" BETWEEN 0 AND 100),
  ADD CONSTRAINT "SessionAnalysis_riskMark_valid" CHECK ("riskMark" IS NULL OR "riskMark" IN ('right', 'wrong')),
  ADD CONSTRAINT "SessionAnalysis_text_encrypted" CHECK (
    ("summary" IS NULL OR "summary" LIKE 'v1:%') AND
    ("riskReasons" IS NULL OR "riskReasons" LIKE 'v1:%') AND
    ("planDraft" IS NULL OR "planDraft" LIKE 'v1:%') AND
    ("reviewSummary" IS NULL OR "reviewSummary" LIKE 'v1:%')
  );

-- Settings: one row only, with sensible values, and it exists from the start.
ALTER TABLE "Settings"
  ADD CONSTRAINT "Settings_single_row" CHECK ("id" = 1),
  ADD CONSTRAINT "Settings_values_valid" CHECK ("riskThreshold" BETWEEN 1 AND 100 AND "mediumFrom" BETWEEN 0 AND 99 AND "mediumFrom" < "riskThreshold");
INSERT INTO "Settings" ("id", "riskThreshold", "mediumFrom", "updatedAt") VALUES (1, 70, 40, CURRENT_TIMESTAMP);

-- Lock-down for Supabase, like every other table (spec rule A3).
ALTER TABLE "SessionAnalysis" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Settings" ENABLE ROW LEVEL SECURITY;
