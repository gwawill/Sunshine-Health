-- CreateTable
CREATE TABLE "TreatmentPlan" (
    "id" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "doctorId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "analysisId" UUID,
    "goals" TEXT NOT NULL,
    "careSteps" TEXT NOT NULL,
    "warningSigns" TEXT NOT NULL,
    "nextAppointmentDate" TIMESTAMPTZ NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'approved',
    "approvedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TreatmentPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlanTask" (
    "id" UUID NOT NULL,
    "planId" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "doneDates" DATE[],

    CONSTRAINT "PlanTask_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TreatmentPlan_patientId_status_idx" ON "TreatmentPlan"("patientId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "TreatmentPlan_patientId_version_key" ON "TreatmentPlan"("patientId", "version");

-- CreateIndex
CREATE INDEX "PlanTask_planId_idx" ON "PlanTask"("planId");

-- AddForeignKey
ALTER TABLE "TreatmentPlan" ADD CONSTRAINT "TreatmentPlan_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreatmentPlan" ADD CONSTRAINT "TreatmentPlan_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreatmentPlan" ADD CONSTRAINT "TreatmentPlan_analysisId_fkey" FOREIGN KEY ("analysisId") REFERENCES "SessionAnalysis"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlanTask" ADD CONSTRAINT "PlanTask_planId_fkey" FOREIGN KEY ("planId") REFERENCES "TreatmentPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Safety nets: known values only, text always stored encrypted,
-- and at most one current (approved) plan per patient.
ALTER TABLE "TreatmentPlan"
  ADD CONSTRAINT "TreatmentPlan_status_valid" CHECK ("status" IN ('approved', 'replaced')),
  ADD CONSTRAINT "TreatmentPlan_version_positive" CHECK ("version" >= 1),
  ADD CONSTRAINT "TreatmentPlan_text_encrypted" CHECK ("goals" LIKE 'v1:%' AND "careSteps" LIKE 'v1:%' AND "warningSigns" LIKE 'v1:%');
CREATE UNIQUE INDEX "TreatmentPlan_one_current_per_patient" ON "TreatmentPlan"("patientId") WHERE "status" = 'approved';
ALTER TABLE "PlanTask" ADD CONSTRAINT "PlanTask_text_encrypted" CHECK ("text" LIKE 'v1:%');

-- Lock-down for Supabase, like every other table (spec rule A3).
ALTER TABLE "TreatmentPlan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PlanTask" ENABLE ROW LEVEL SECURITY;
