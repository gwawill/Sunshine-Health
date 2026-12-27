-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "followUpOfId" UUID,
ADD COLUMN     "referralConfirmed" BOOLEAN,
ADD COLUMN     "referredFromId" UUID;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_followUpOfId_fkey" FOREIGN KEY ("followUpOfId") REFERENCES "Booking"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_referredFromId_fkey" FOREIGN KEY ("referredFromId") REFERENCES "Booking"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- A booking is a follow-up or a referral, never both.
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_followup_or_referral"
  CHECK ("followUpOfId" IS NULL OR "referredFromId" IS NULL);

-- An unconfirmed referral is always still pending.
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_unconfirmed_referral_pending"
  CHECK ("referralConfirmed" IS DISTINCT FROM false OR "status" = 'pending');
