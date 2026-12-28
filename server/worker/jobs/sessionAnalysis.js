// The AI summary after a finished chat (spec story 5, design 8.4, task T13).
// The job carries only { analysisId }. Everything else is loaded here.
//
// Steps:
//   1. Claim the analysis (only one worker may work on it).
//   2. Check we may send data to the AI provider (BAA rule, llm/config.js).
//   3. Load the scores, the chat and the people. Remove PHI.
//   4. Ask the AI. Check the answer's shape. Flag medication words.
//   5. Turn the risk score into a level. Save everything (encrypted).
//   6. Audit log entry. Tell the doctor. A high-risk result also gets an
//      alert, saved together with the result, then sent (task T15).
// A failed try is tried again (3 tries). After the last one, the analysis
// is "failed" and the doctor is told to write the summary by hand.

import { makeVault, redactAll, restore } from "../../lib/redact.js";
import { riskLevel, DEFAULT_RISK_SETTINGS } from "../../lib/risk.js";
import { planMentionsMedication } from "../../lib/medication.js";
import { NOTIFICATION_PATHS } from "../../lib/notificationPaths.js";
import { jobSettings } from "../../lib/jobRules.js";
import { checkLlmAllowed, LlmNotAllowedError } from "../../llm/config.js";
import { buildPrompt } from "../../llm/prompt.js";
import { currentPlanOf } from "../../lib/plans.js";
import { newAlertData } from "../../lib/alerts.js";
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

export const makeSessionAnalysisJob = ({ db, llm, config, writeAudit, sendAlert, log = console, clock = () => new Date() }) =>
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
    // The vault remembers what each numbered tag stands for. It never
    // leaves this process. Step 5 uses it to put the details back.
    const vault = makeVault();
    const { texts, count: chatRedactions } = redactAll(messages.map((m) => m.text), known, vault);
    const cleanMessages = messages.map((m, i) => ({ senderRole: m.senderRole, text: texts[i] }));

    // On a later visit, the AI changes the current plan instead of starting
    // again. The plan was written by a doctor, so PHI is removed from it too.
    const plan = await currentPlanOf(db, analysis.patientId);
    let planRedactions = 0;
    const cleanPlan = plan && Object.fromEntries(
      ["goals", "patientTasks", "careSteps", "warningSigns"].map((key) => {
        const r = redactAll(plan[key], known, vault);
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

    // 4. Ask the AI and check its answer. A problem here is a failed try.
    const started = Date.now();
    let result;
    let level;
    let settings;
    let usedModel;
    try {
      const answer = await llm(prompt);
      usedModel = answer.model;
      // Put the real details back, so nobody sees "[PHONE_1]". A tag the AI
      // made up itself stays; the doctor must fix it before approving.
      result = restore(parseAnalysis(answer.content), vault);
      settings = (await db.settings.findUnique({ where: { id: 1 } })) ?? DEFAULT_RISK_SETTINGS;
      level = riskLevel(result.riskScore, settings);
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

    // 5. Save. A high-risk result and its alert are saved together, so a
    //    high-risk result can never exist without its alert (rule A4).
    const saveReady = db.sessionAnalysis.updateMany({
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
    let alert = null;
    if (level === "high") {
      const alertTime = clock();
      const saved = await db.$transaction([
        saveReady,
        db.alert.create({
          // Times count from now (when the alert is saved), not from the job start.
          data: { ...newAlertData(
            { type: "high-risk", source: "session", patientId: analysis.patientId, doctorId: analysis.doctorId, refId: analysisId },
            alertTime
          ), createdAt: alertTime },
        }),
      ]);
      alert = saved[1];
    } else {
      await saveReady;
    }

    // 6. Audit and tell the doctor. These never undo the saved result:
    //    a problem is logged, and an unsent alert is sent again by the timers.
    const safely = async (what, fn) => {
      try {
        await fn();
      } catch (err) {
        log.error(`[analysis] ${analysisId}: ${what} failed: ${err.message}`);
      }
    };
    await safely("audit", () => audit("ok", { model: usedModel || config.model, redactions, durationMs: Date.now() - started }));
    await safely("notification", () =>
      db.notification.create({
        data: {
          userId: doctor.userId,
          type: "session-summary-ready",
          message: "A chat summary is ready to review.",
          onClickPath: NOTIFICATION_PATHS.DOCTOR_REVIEWS,
        },
      })
    );
    if (alert) await safely("alert send", () => sendAlert(alert, doctor.userId));
    return { ready: true, riskLevel: level, alertId: alert?.id ?? null };
  };
