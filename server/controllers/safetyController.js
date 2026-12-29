// The admin safety dashboard (spec story 10, FR-023, design 9.4, task T20).
// Every route here is admin only (routes/adminRoutes.js).

import prisma from "../lib/db.js";
import { buildEntry } from "../lib/audit.js";
import { RULES, DEFAULT_RISK_SETTINGS, checkRiskSettings, InvalidRiskInputError } from "../lib/risk.js";

const serverError = (res, err) =>
  res.status(500).json({ success: false, message: "Internal Server Error!", error: err.message });

const LEVELS = ["low", "medium", "high"];
const AUDIT_PAGE_SIZE = 50;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

//************** RIGHT / WRONG MARKS PER RISK LEVEL ***********/
// From the doctors' reviews of the AI's risk level (spec story 6).
export const getStats = async (req, res) => {
  try {
    const groups = await prisma.sessionAnalysis.groupBy({
      by: ["riskLevel", "riskMark"],
      where: { status: "reviewed", riskMark: { not: null }, riskLevel: { not: null } },
      _count: { _all: true },
    });
    const data = LEVELS.map((level) => {
      const count = (mark) => groups.find((g) => g.riskLevel === level && g.riskMark === mark)?._count._all ?? 0;
      const right = count("right");
      const wrong = count("wrong");
      return { level, right, wrong, total: right + wrong };
    });
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return serverError(res, err);
  }
};

const currentSettings = async () => {
  const s = (await prisma.settings.findUnique({ where: { id: 1 } })) ?? DEFAULT_RISK_SETTINGS;
  return { riskThreshold: s.riskThreshold, mediumFrom: s.mediumFrom, updatedAt: s.updatedAt ?? null };
};

// The fixed rules, shown as locked. They live in code, not in Settings.
const LOCKED_RULES = [
  { rule: "Self-harm answer above 0 (PHQ-9 question 9 or the weekly check-in)", value: `above ${RULES.SELF_HARM_ABOVE}` },
  { rule: "PHQ-9 total at booking", value: `${RULES.SEVERE_PHQ9_FROM} or more` },
  { rule: "GAD-7 total at booking", value: `${RULES.SEVERE_GAD7_FROM} or more` },
  { rule: "Weekly check-in mood", value: `${RULES.LOWEST_MOOD} (the lowest)` },
];

//************** THE RISK SETTINGS ***********/
export const getSettings = async (req, res) => {
  try {
    return res.status(200).json({ success: true, data: { ...(await currentSettings()), lockedRules: LOCKED_RULES } });
  } catch (err) {
    return serverError(res, err);
  }
};

// Body: { riskThreshold: 1-100, mediumFrom: 0-99 }, mediumFrom below the
// threshold. The next AI summary uses the new values. Written to the audit log.
export const putSettings = async (req, res) => {
  try {
    const { riskThreshold, mediumFrom } = req.body ?? {};
    try {
      checkRiskSettings({ riskThreshold, mediumFrom });
    } catch (err) {
      if (err instanceof InvalidRiskInputError) {
        return res.status(422).json({
          success: false,
          message: "The threshold must be a whole number from 1 to 100, and \"medium from\" must be below it.",
        });
      }
      throw err;
    }
    // Saved and logged together: a change is never left out of the log.
    const saved = await prisma.$transaction(async (tx) => {
      const s = await tx.settings.upsert({
        where: { id: 1 },
        update: { riskThreshold, mediumFrom },
        create: { id: 1, riskThreshold, mediumFrom },
      });
      await tx.auditLog.create({
        data: buildEntry({ actorId: req.userId, actorRole: "admin", action: "settings.update", targetType: "Settings" }),
      });
      return s;
    });
    return res.status(200).json({
      success: true,
      message: "Saved. The next AI summary will use these values.",
      data: { riskThreshold: saved.riskThreshold, mediumFrom: saved.mediumFrom, updatedAt: saved.updatedAt },
    });
  } catch (err) {
    return serverError(res, err);
  }
};

//************** THE AUDIT LOG, NEWEST FIRST ***********/
// ?page=1 (50 a page). Names are shown for doctors and admins only;
// a patient appears as "patient".
export const getAudit = async (req, res) => {
  try {
    const page = Math.max(1, Math.min(10000, Number.parseInt(req.query.page, 10) || 1));
    //Optional: only who opened one patient's data (spec B13, T29).
    const patientId = req.query.patientId ? String(req.query.patientId) : null;
    if (patientId && !UUID_PATTERN.test(patientId)) {
      return res.status(422).json({ success: false, message: "Please pick a patient from the list." });
    }
    const where = patientId ? { targetType: "Patient", targetId: patientId } : {};
    const [total, rows] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({ where, orderBy: { at: "desc" }, skip: (page - 1) * AUDIT_PAGE_SIZE, take: AUDIT_PAGE_SIZE }),
    ]);
    const staffIds = [...new Set(rows.filter((r) => r.actorId && ["doctor", "admin"].includes(r.actorRole)).map((r) => r.actorId))];
    const patientIds = [...new Set(rows.filter((r) => r.targetType === "Patient" && r.targetId).map((r) => r.targetId))];
    const names = new Map(
      (await prisma.user.findMany({ where: { id: { in: [...staffIds, ...patientIds] } }, select: { id: true, name: true } })).map((u) => [
        u.id,
        u.name,
      ])
    );
    const data = rows.map((r) => ({
      id: r.id,
      at: r.at,
      actorRole: r.actorRole,
      actorName: names.get(r.actorId) ?? null,
      action: r.action,
      targetType: r.targetType,
      targetId: r.targetId,
      //For "viewed" lines: whose data was opened.
      patientName: r.targetType === "Patient" ? names.get(r.targetId) ?? null : null,
      provider: r.provider,
      model: r.model,
      redactions: r.redactions,
      outcome: r.outcome,
      durationMs: r.durationMs,
    }));
    return res.status(200).json({ success: true, data, page, pageSize: AUDIT_PAGE_SIZE, total });
  } catch (err) {
    return serverError(res, err);
  }
};

//************** REVIEWS MORE THAN 24 HOURS LATE ***********/
export const getOverdue = async (req, res) => {
  try {
    const rows = await prisma.sessionAnalysis.findMany({
      where: { status: { in: ["ready", "failed"] }, reviewDueAt: { lt: new Date() } },
      orderBy: { reviewDueAt: "desc" }, // newest first
      select: {
        id: true,
        status: true,
        riskLevel: true,
        reviewDueAt: true,
        doctor: { select: { firstName: true, lastName: true } },
      },
    });
    return res.status(200).json({ success: true, data: rows });
  } catch (err) {
    return serverError(res, err);
  }
};

//************** ALL OPEN ALERTS ***********/
// Every open alert, at any stage. The admin can acknowledge them with
// POST /api/v1/alerts/:id/acknowledge.
export const getOpenAlerts = async (req, res) => {
  try {
    const rows = await prisma.alert.findMany({
      where: { status: "open" },
      orderBy: { createdAt: "desc" }, // newest first
      select: {
        id: true,
        type: true,
        source: true,
        stage: true,
        createdAt: true,
        nextActionAt: true,
        patient: { select: { name: true } },
        doctor: { select: { firstName: true, lastName: true } },
      },
    });
    return res.status(200).json({ success: true, data: rows });
  } catch (err) {
    return serverError(res, err);
  }
};
