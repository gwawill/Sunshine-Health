-- CreateTable
CREATE TABLE "CheckIn" (
    "id" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "planId" UUID,
    "weekStart" DATE NOT NULL,
    "mood" INTEGER NOT NULL,
    "selfHarm" INTEGER NOT NULL,
    "note" TEXT,
    "highRisk" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CheckIn_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CheckIn_patientId_weekStart_key" ON "CheckIn"("patientId", "weekStart");

-- AddForeignKey
ALTER TABLE "CheckIn" ADD CONSTRAINT "CheckIn_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckIn" ADD CONSTRAINT "CheckIn_planId_fkey" FOREIGN KEY ("planId") REFERENCES "TreatmentPlan"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Safety nets: valid answers, encrypted note, self-harm always high risk.
ALTER TABLE "CheckIn"
  ADD CONSTRAINT "CheckIn_mood_range" CHECK ("mood" BETWEEN 1 AND 5),
  ADD CONSTRAINT "CheckIn_selfHarm_range" CHECK ("selfHarm" BETWEEN 0 AND 3),
  ADD CONSTRAINT "CheckIn_selfHarm_is_high_risk" CHECK ("selfHarm" = 0 OR "highRisk"),
  ADD CONSTRAINT "CheckIn_lowest_mood_is_high_risk" CHECK ("mood" > 1 OR "highRisk"),
  ADD CONSTRAINT "CheckIn_note_encrypted" CHECK ("note" IS NULL OR "note" LIKE 'v1:%');

-- Lock-down for Supabase, like every other table (spec rule A3).
ALTER TABLE "CheckIn" ENABLE ROW LEVEL SECURITY;
