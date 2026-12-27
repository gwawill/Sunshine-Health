// Ends an appointment chat (spec story 4, design 8.3).
//
// Two ways in, one function:
//   - the doctor clicks "Finish"            -> endedBy "doctor"
//   - the timer finds the time is over       -> endedBy "timeout"
//
// Result:
//   - someone wrote a message -> status "completed"
//   - nobody wrote anything    -> status "missed"
//
// It only ever works once per booking, even if both ways happen together:
// the update only matches a booking that is still "approved".
// A completed chat also starts the AI summary (task T13).

import prisma from "./db.js";
import { startAnalysis } from "./analysisStart.js";

// Builds the function. "db" and "onEnded" can be swapped in tests.
// onEnded({ bookingId, status, endedBy }) runs after a successful end,
// for example to tell both people in the chat.
// afterCompleted(bookingId) runs when the chat ended as "completed":
// it starts the AI summary. A problem there never stops the chat ending.
export const makeEndChat = ({ db, onEnded = () => {}, afterCompleted = () => {}, clock = () => new Date(), log = console }) =>
  async (bookingId, endedBy) => {
    if (endedBy !== "doctor" && endedBy !== "timeout") {
      throw new Error(`endChat: endedBy must be "doctor" or "timeout".`);
    }
    const messages = await db.chatMessage.count({ where: { bookingId } });
    const status = messages > 0 ? "completed" : "missed";

    const { count } = await db.booking.updateMany({
      where: { id: bookingId, status: "approved" },
      data: { status, chatEndedAt: clock(), chatEndedBy: endedBy },
    });
    if (count === 0) {
      // Already ended (or not an approved booking). Nothing to do.
      return { ended: false };
    }

    const result = { ended: true, bookingId, status, endedBy };
    await onEnded(result);
    if (status === "completed") {
      try {
        await afterCompleted(bookingId);
      } catch (err) {
        log.error(`[chat] could not start the AI summary for ${bookingId}: ${err.message}`);
      }
    }
    return result;
  };

// The listener is set by the chat connection (socket/index.js),
// so the timer and the Finish button both tell the people in the chat.
let endedListener = () => {};
export const setChatEndedListener = (fn) => {
  endedListener = fn;
};

export const endChat = makeEndChat({
  db: prisma,
  onEnded: (result) => endedListener(result),
  afterCompleted: startAnalysis,
});
