-- Chat messages during an appointment (design 5.5). The text is encrypted.

-- CreateTable
CREATE TABLE "ChatMessage" (
    "id" UUID NOT NULL,
    "bookingId" UUID NOT NULL,
    "senderId" UUID NOT NULL,
    "senderRole" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "sentAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ChatMessage_bookingId_sentAt_idx" ON "ChatMessage"("bookingId", "sentAt");

-- AddForeignKey
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Safety net: only these two roles, and the text is always stored encrypted.
ALTER TABLE "ChatMessage"
  ADD CONSTRAINT "ChatMessage_senderRole_valid" CHECK ("senderRole" IN ('patient', 'doctor')),
  ADD CONSTRAINT "ChatMessage_text_encrypted" CHECK ("text" LIKE 'v1:%');

-- Lock-down for Supabase, like every other table (spec rule A3).
ALTER TABLE "ChatMessage" ENABLE ROW LEVEL SECURITY;
