import prisma from "../lib/db.js";
import { chatRole } from "../lib/chatRules.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

//************** CHAT HISTORY OF ONE APPOINTMENT ***********/
// Only the booking's patient and doctor may read it (FR-020).
// They can read it at any time, also after the chat has closed.
export const getChatMessages = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const booking = UUID_PATTERN.test(String(bookingId))
      ? await prisma.booking.findUnique({
          where: { id: bookingId },
          select: { userId: true, doctor: { select: { userId: true } } },
        })
      : null;

    // Same answer for "not found" and "not yours": no hints to strangers.
    if (!chatRole(booking, req.userId)) {
      return res.status(404).json({ success: false, message: "Appointment not found." });
    }

    // The text is decrypted on read (lib/fieldCrypto.js).
    const messages = await prisma.chatMessage.findMany({
      where: { bookingId },
      orderBy: { sentAt: "asc" },
      select: { id: true, senderRole: true, text: true, sentAt: true },
    });

    return res.status(200).json({ success: true, data: messages });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error!",
      error: err.message,
    });
  }
};
