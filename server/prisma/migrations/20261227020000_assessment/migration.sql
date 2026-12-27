-- Assessment (design 5.4). PHQ-9 + GAD-7 at booking.

-- CreateTable
CREATE TABLE "Assessment" (
    "id" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "phq9Answers" TEXT NOT NULL,
    "gad7Answers" TEXT NOT NULL,
    "phq9Total" INTEGER NOT NULL,
    "gad7Total" INTEGER NOT NULL,
    "phq9Label" TEXT NOT NULL,
    "gad7Label" TEXT NOT NULL,
    "selfHarm" INTEGER NOT NULL,
    "highRisk" BOOLEAN NOT NULL,
    "validUntil" TIMESTAMPTZ NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Assessment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Assessment_patientId_createdAt_idx" ON "Assessment"("patientId", "createdAt");

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Safety net: the database refuses values that cannot be right,
-- even if our code has a bug.
ALTER TABLE "Assessment"
  ADD CONSTRAINT "Assessment_phq9Total_range" CHECK ("phq9Total" BETWEEN 0 AND 27),
  ADD CONSTRAINT "Assessment_gad7Total_range" CHECK ("gad7Total" BETWEEN 0 AND 21),
  ADD CONSTRAINT "Assessment_selfHarm_range" CHECK ("selfHarm" BETWEEN 0 AND 3),
  -- A self-harm answer above 0 must always be saved as high risk.
  ADD CONSTRAINT "Assessment_selfHarm_is_high_risk" CHECK ("selfHarm" = 0 OR "highRisk"),
  -- Answers must be stored encrypted, never as plain text.
  ADD CONSTRAINT "Assessment_answers_encrypted" CHECK ("phq9Answers" LIKE 'v1:%' AND "gad7Answers" LIKE 'v1:%');

-- Lock-down for Supabase, like every other table (spec rule A3).
ALTER TABLE "Assessment" ENABLE ROW LEVEL SECURITY;
