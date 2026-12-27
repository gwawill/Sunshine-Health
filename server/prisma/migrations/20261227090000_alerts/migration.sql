-- CreateTable
CREATE TABLE "Alert" (
    "id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "patientId" UUID NOT NULL,
    "doctorId" UUID NOT NULL,
    "refId" UUID,
    "status" TEXT NOT NULL DEFAULT 'open',
    "stage" TEXT NOT NULL DEFAULT 'doctor',
    "nextActionAt" TIMESTAMPTZ NOT NULL,
    "acknowledgedById" UUID,
    "acknowledgedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Alert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AlertSend" (
    "id" UUID NOT NULL,
    "alertId" UUID NOT NULL,
    "toUserId" UUID NOT NULL,
    "channels" TEXT[],
    "sentAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AlertSend_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Alert_status_nextActionAt_idx" ON "Alert"("status", "nextActionAt");

-- CreateIndex
CREATE INDEX "Alert_doctorId_status_idx" ON "Alert"("doctorId", "status");

-- CreateIndex
CREATE INDEX "Alert_refId_idx" ON "Alert"("refId");

-- CreateIndex
CREATE INDEX "AlertSend_alertId_idx" ON "AlertSend"("alertId");

-- AddForeignKey
ALTER TABLE "Alert" ADD CONSTRAINT "Alert_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alert" ADD CONSTRAINT "Alert_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alert" ADD CONSTRAINT "Alert_acknowledgedById_fkey" FOREIGN KEY ("acknowledgedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlertSend" ADD CONSTRAINT "AlertSend_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "Alert"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlertSend" ADD CONSTRAINT "AlertSend_toUserId_fkey" FOREIGN KEY ("toUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Safety nets: only known values; an acknowledged alert says who and when.
ALTER TABLE "Alert"
  ADD CONSTRAINT "Alert_type_valid" CHECK ("type" IN ('high-risk', 'review-overdue', 'disengaged', 'analysis-failed')),
  ADD CONSTRAINT "Alert_source_valid" CHECK ("source" IN ('session', 'checkin', 'system')),
  ADD CONSTRAINT "Alert_status_valid" CHECK ("status" IN ('open', 'acknowledged')),
  ADD CONSTRAINT "Alert_stage_valid" CHECK ("stage" IN ('doctor', 'doctor-resent', 'admin')),
  ADD CONSTRAINT "Alert_acknowledged_has_time" CHECK ("status" = 'open' OR "acknowledgedAt" IS NOT NULL);
ALTER TABLE "AlertSend"
  ADD CONSTRAINT "AlertSend_channels_valid" CHECK ("channels" <@ ARRAY['inapp', 'email']::text[] AND cardinality("channels") >= 1);

-- Lock-down for Supabase, like every other table (spec rule A3).
ALTER TABLE "Alert" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AlertSend" ENABLE ROW LEVEL SECURITY;
