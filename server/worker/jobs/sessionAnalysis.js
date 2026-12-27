// The AI summary after a finished chat (spec story 5, design 8.4, task T13).
// The job carries only { analysisId }. Everything else is loaded here.
//
// Steps:
//   1. Claim the analysis (only one worker may work on it).
//   2. Check we may send data to the AI provider (BAA rule, llm/config.js).
//   3. Load the scores, the chat and the people. Remove PHI.
//   4. Ask the AI. Check the answer's shape. Flag medication words.
//   5. Turn the risk score into a level. Save everything (encrypted).
//   6. Audit log entry. Tell the doctor.
// A failed try is tried again (3 tries). After the last one, the analysis
// is "failed" and the doctor is told to write the summary by hand.

import { redactAll } from "../../lib/redact.js";
import { riskLevel, DEFAULT_RISK_SETTINGS } from "../../lib/risk.js";
import { planMentionsMedication } from "../../lib/medication.js";
import { NOTIFICATION_PATHS } from "../../lib/notificationPaths.js";
import { jobSettings } from "../../lib/jobRules.js";
import { checkLlmAllowed, LlmNotAllowedError } from "../../llm/config.js";
import { buildPrompt } from "../../llm/prompt.js";
import { currentPlanOf } from "../../lib/plans.js";
import { parseAnalysis } from "../../llm/schema.js";

// A "processing" analysis untouched for this long is taken over
// (the worker that had it probably stopped).
export const STALE_PROCESSING_MS = 10 * 60 * 1000;

// Short, safe reasons for the doctor. Never the provider's raw error.
const reasonFor = (err) => {
  if (err instanceof LlmNotAllowedError) return "The AI provider may not receive patient data here (no HIPAA agreement).";
  if (/wrong shape|not valid JSON|empty answer/.test(err.message)) return "The AI's answer could not be used.";
  if (/did not answer within/.test(err.message)) return "The AI took too long to answer.";
  return "The AI service did not answer correctly.";
};

export const makeSessionAnalysisJob = ({ db, llm, config, writeAudit, log = console, clock = () => new Date() }) =>
  async ({ analysisId }, { attempt = 1 } = {}) => {
    const now = clock();
    const maxAttempts = jobSettings("analysis.session").attempts;

    // 1. Claim it: only if waiting, or stuck with a worker that stopped.
    const claimed = await db.sessionAnalysis.updateMany({
      where: {
        id: analysisId,
        OR: [
          { status: "queued" },
          { status: "processing", updatedAt: { lt: new Date(now.getTime() - STALE_PROCESSING_MS) } },
        ],
      },
      data: { status: "processing", attempts: { increment: 1 } },
    });
    if (claimed.count === 0) return { skipped: true };

    const analysis = await db.sessionAnalysis.findUnique({
      where: { id: analysisId },
      select: {
        id: true,
        doctorId: true,
        patientId: true,
        booking: {
          select: {
            id: true,
            chatEndedBy: true,
            assessment: { select: { phq9Total: true, phq9Label: true, gad7Total: true, gad7Label: true, selfHarm: true } },
            user: { select: { name: true, email: true } },
            doctor: {
              select: { userId: true, firstName: true, lastName: true, phoneNumber: true, website: true, address: true, specialization: true },
            },
          },
        },
      },
    });
    const booking = analysis.booking;
    const doctor = booking.doctor;
    // Who started this AI call, for the audit log (spec rule A3).
    const actor =
      booking.chatEndedBy === "doctor"
        ? { actorId: doctor.userId, actorRole: "doctor" }
        : { actorRole: "system" };

    const audit = (outcome, extra = {}) =>
      writeAudit({
        ...actor,
        action: "llm.session_analysis",
        targetType: "SessionAnalysis",
        targetId: analysisId,
        provider: config.provider,
        model: config.model,
        outcome,
        ...extra,
      });

    const fail = async (err) => {
      await db.sessionAnalysis.updateMany({
        where: { id: analysisId, status: "processing" },
        data: { status: "failed", failReason: reasonFor(err) },
      });
      await db.notification.create({
        data: {
          userId: doctor.userId,
          type: "session-summary-failed",
          message: "A chat summary could not be made. Please write it by hand.",
          onClickPath: NOTIFICATION_PATHS.DOCTOR_REVIEWS,
        },
      });
      log.error(`[analysis] ${analysisId} failed: ${err.message}`);
      return { failed: true };
    };

    // 2. May we send data to this provider? If not, no retry helps.
    let warning;
    try {
      warning = checkLlmAllowed(config);
    } catch (err) {
      await audit("error");
      return fail(err);
    }
    if (warning) log.warn(`[analysis] ${warning}`);

    // 3. The chat, with PHI removed.
    const messages = await db.chatMessage.findMany({
      where: { bookingId: booking.id },
      orderBy: { sentAt: "asc" },
      select: { senderRole: true, text: true },
    });
    const known = { patient: booking.user, doctor };
    const { texts, count: chatRedactions } = redactAll(messages.map((m) => m.text), known);
    const cleanMessages = messages.map((m, i) => ({ senderRole: m.senderRole, text: texts[i] }));

    // On a later visit, the AI changes the current plan instead of starting
    // again. The plan was written by a doctor, so PHI is removed from it too.
    const plan = await currentPlanOf(db, analysis.patientId);
    let planRedactions = 0;
    const cleanPlan = plan && Object.fromEntries(
      ["goals", "patientTasks", "careSteps", "warningSigns"].map((key) => {
        const r = redactAll(plan[key], known);
        planRedactions += r.count;
        return [key, r.texts];
      })
    );
    const redactions = chatRedactions + planRedactions;

    const prompt = buildPrompt({
      assessment: booking.assessment,
      messages: cleanMessages,
      currentPlan: cleanPlan,
      specialization: doctor.specialization,
    });

    // 4-5. Ask the AI, check, save.
    const started = Date.now();
    try {
      const { content, model } = await llm(prompt);
      const result = parseAnalysis(content);
      const settings = (await db.settings.findUnique({ where: { id: 1 } })) ?? DEFAULT_RISK_SETTINGS;
      const level = riskLevel(result.riskScore, settings);

      await db.sessionAnalysis.updateMany({
        where: { id: analysisId, status: "processing" },
        data: {
          status: "ready",
          summary: result.summary,
          riskScore: result.riskScore,
          riskReasons: result.riskReasons,
          planDraft: result.plan,
          riskLevel: level,
          thresholdUsed: settings.riskThreshold,
          medicationFlag: planMentionsMedication(result.plan),
          failReason: null,
        },
      });
      // 6. Audit and tell the doctor.
      await audit("ok", { model: model || config.model, redactions, durationMs: Date.now() - started });
      await db.notification.create({
        data: {
          userId: doctor.userId,
          type: "session-summary-ready",
          message: "A chat summary is ready to review.",
          onClickPath: NOTIFICATION_PATHS.DOCTOR_REVIEWS,
        },
      });
      return { ready: true, riskLevel: level };
    } catch (err) {
      await audit("error", { redactions, durationMs: Date.now() - started });
      if (attempt >= maxAttempts) return fail(err);
      // Let the next try claim it again, then ask the queue to retry.
      await db.sessionAnalysis.updateMany({
        where: { id: analysisId, status: "processing" },
        data: { status: "queued" },
      });
      throw err;
    }
  };
