-- How a chat ended (T10). Optional, so older bookings still load.

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "chatEndedAt" TIMESTAMPTZ,
ADD COLUMN     "chatEndedBy" TEXT;

-- CreateIndex: the timer looks for approved bookings whose time is over.
CREATE INDEX "Booking_status_endAt_idx" ON "Booking"("status", "endAt");

-- Safety net: only these two ways to end a chat.
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_chatEndedBy_valid"
  CHECK ("chatEndedBy" IS NULL OR "chatEndedBy" IN ('doctor', 'timeout'));
