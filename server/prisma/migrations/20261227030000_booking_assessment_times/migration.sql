-- Booking: link to the assessment, and the real start and end time (design 5.3).
-- All optional, so bookings made before this step still load.

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "assessmentId" UUID,
ADD COLUMN     "endAt" TIMESTAMPTZ,
ADD COLUMN     "startAt" TIMESTAMPTZ;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Safety net: an appointment must end after it starts.
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_endAt_after_startAt"
  CHECK ("startAt" IS NULL OR "endAt" IS NULL OR "endAt" > "startAt");
