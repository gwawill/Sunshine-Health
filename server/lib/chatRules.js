// Chat rules (spec story 4, FR-007). Pure: no database, easy to test.
//
// The chat is open only:
//   - for the booking's patient and doctor
//   - when the booking is "approved"
//   - during the booked time (startAt to endAt)
// A message can only be sent when both people are present.

export const MAX_MESSAGE_LENGTH = 2000;

// "patient", "doctor", or null if this user is not part of the booking.
// booking: { userId, doctor: { userId } }
export const chatRole = (booking, userId) => {
  if (!booking || !userId) return null;
  if (booking.userId === userId) return "patient";
  if (booking.doctor?.userId === userId) return "doctor";
  return null;
};

// Why the chat cannot open now, or null if it can.
// booking: { status, startAt, endAt }
export const chatClosedReason = (booking, now = new Date()) => {
  if (booking.status === "completed" || booking.status === "missed") {
    return "This chat has ended.";
  }
  if (booking.status !== "approved") {
    return "The chat opens only for an accepted appointment.";
  }
  if (!booking.startAt || !booking.endAt) {
    return "This appointment has no set time, so the chat cannot open.";
  }
  if (now < booking.startAt) {
    return "The chat is not open yet. It opens at the appointment time.";
  }
  if (now >= booking.endAt) {
    return "The appointment time is over, so the chat is closed.";
  }
  return null;
};

// Cleans a message. Returns { text } or { error }.
export const cleanMessage = (text) => {
  if (typeof text !== "string") return { error: "A message must be text." };
  const trimmed = text.trim();
  if (!trimmed) return { error: "The message is empty." };
  if (trimmed.length > MAX_MESSAGE_LENGTH) {
    return { error: `A message can have at most ${MAX_MESSAGE_LENGTH} characters.` };
  }
  return { text: trimmed };
};
