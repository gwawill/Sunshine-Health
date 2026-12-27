// Starts the AI summary for a chat that ended as "completed" (task T13).
//
// 1. Save an analysis marked "queued" (once per booking).
// 2. Put a job on the queue for the worker.
// If the queue cannot be reached, the analysis stays "queued" and the
// timer sends the job again later (requeueStuckAnalyses). Never lost.

import prisma from "./db.js";
import { publish } from "./queue.js";

// The doctor should review within 24 hours of the chat's end (FR-017).
export const REVIEW_WINDOW_MS = 24 * 60 * 60 * 1000;
// A "queued" analysis with no progress for this long is sent again.
export const REQUEUE_AFTER_MS = 5 * 60 * 1000;

export const makeStartAnalysis = ({ db, enqueue, log = console, clock = () => new Date() }) =>
  async (bookingId) => {
    const booking = await db.booking.findUnique({
      where: { id: bookingId },
      select: { userId: true, doctorId: true, chatEndedAt: true, analysis: { select: { id: true } } },
    });
    if (!booking) return null;

    // Only one analysis per booking (the column is unique too).
    const analysis =
      booking.analysis ??
      (await db.sessionAnalysis.create({
        data: {
          bookingId,
          patientId: booking.userId,
          doctorId: booking.doctorId,
          status: "queued",
          reviewDueAt: new Date((booking.chatEndedAt ?? clock()).getTime() + REVIEW_WINDOW_MS),
        },
        select: { id: true },
      }));

    // Hand the job to RabbitMQ in the background: the doctor's "Finish"
    // should not wait for the cloud queue. The analysis is already saved,
    // so if this fails, the timer sends it again (requeueStuckAnalyses).
    Promise.resolve()
      .then(() => enqueue("analysis.session", { analysisId: analysis.id }))
      .catch((err) => {
        log.error(`[analysis] could not queue ${analysis.id} now (${err.message}); the timer will retry.`);
      });
    return analysis.id;
  };

export const startAnalysis = makeStartAnalysis({ db: prisma, enqueue: publish });

// Timer job: send again analyses that waited too long without progress.
// Also takes over ones stuck in "processing" (their worker stopped).
export const makeRequeueStuck = ({ db, enqueue, clock = () => new Date() }) => async () => {
  const now = clock();
  const old = new Date(now.getTime() - REQUEUE_AFTER_MS);
  const stuck = await db.sessionAnalysis.findMany({
    where: {
      OR: [
        { status: "queued", updatedAt: { lt: old } },
        { status: "processing", updatedAt: { lt: new Date(now.getTime() - 2 * REQUEUE_AFTER_MS) } },
      ],
    },
    select: { id: true },
    take: 50,
  });
  let sent = 0;
  for (const { id } of stuck) {
    // Mark it "queued" with a fresh time: a worker can claim it again,
    // and the timer will not send it again for another 5 minutes.
    await db.sessionAnalysis.updateMany({
      where: { id, status: { in: ["queued", "processing"] } },
      data: { status: "queued", updatedAt: now },
    });
    try {
      await enqueue("analysis.session", { analysisId: id });
      sent++;
    } catch {
      // The queue is still down. Next run tries again.
    }
  }
  return { checked: stuck.length, sent };
};

export const requeueStuckAnalyses = makeRequeueStuck({ db: prisma, enqueue: publish });
