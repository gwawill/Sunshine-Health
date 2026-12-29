import prisma from "../lib/db.js";
import { writeAudit } from "../lib/audit.js";
import { canAcknowledge, acknowledge } from "../lib/alerts.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const serverError = (res, err) =>
  res.status(500).json({ success: false, message: "Internal Server Error!", error: err.message });

const loadUser = (id) =>
  prisma.user.findUnique({ where: { id }, select: { id: true, isAdmin: true, isDoctor: true } });

const ALERT_SELECT = {
  id: true,
  type: true,
  source: true,
  status: true,
  stage: true,
  refId: true,
  createdAt: true,
  acknowledgedAt: true,
  patient: { select: { name: true } },
};

//************** MY ALERTS (DOCTOR OR ADMIN) ***********/
// Doctor: their own patients' alerts.
// Admin: alerts that were passed on to the admin (task T16).
// Open ones first, then the 50 most recent acknowledged ones.
export const listAlerts = async (req, res) => {
  try {
    const user = await loadUser(req.userId);
    let where;
    if (user?.isAdmin) {
      where = { stage: "admin" };
    } else if (user?.isDoctor) {
      const doctor = await prisma.doctor.findUnique({ where: { userId: user.id }, select: { id: true } });
      where = { doctorId: doctor?.id ?? "00000000-0000-0000-0000-000000000000" };
    } else {
      return res.status(403).json({ success: false, message: "You do not have access to this." });
    }

    const [open, done] = await Promise.all([
      // Open alerts first, then acknowledged ones. Newest first in each.
      prisma.alert.findMany({ where: { ...where, status: "open" }, orderBy: { createdAt: "desc" }, select: ALERT_SELECT }),
      prisma.alert.findMany({ where: { ...where, status: "acknowledged" }, orderBy: { acknowledgedAt: "desc" }, take: 50, select: ALERT_SELECT }),
    ]);
    // Where the doctor can see the details (the review of that chat).
    const withLink = (a) => ({
      ...a,
      detailPath: user.isDoctor && a.source === "session" && a.refId ? `/doctor/reviews/${a.refId}` : null,
    });
    return res.status(200).json({ success: true, data: [...open, ...done].map(withLink) });
  } catch (err) {
    return serverError(res, err);
  }
};

//************** ACKNOWLEDGE AN ALERT ***********/
// Only the alert's doctor, or an admin (FR-018). Written to the audit log.
export const acknowledgeAlert = async (req, res) => {
  try {
    const { id } = req.params;
    if (!UUID_PATTERN.test(String(id))) {
      return res.status(404).json({ success: false, message: "Alert not found." });
    }
    const [user, alert] = await Promise.all([
      loadUser(req.userId),
      prisma.alert.findUnique({ where: { id }, select: { id: true, status: true, doctor: { select: { userId: true } } } }),
    ]);
    if (!alert) return res.status(404).json({ success: false, message: "Alert not found." });
    if (!canAcknowledge(alert, user)) {
      return res.status(403).json({ success: false, message: "Only the patient's doctor or an admin can acknowledge this alert." });
    }
    if (!(await acknowledge(prisma, id, user.id))) {
      return res.status(409).json({ success: false, message: "This alert was already acknowledged." });
    }
    await writeAudit({
      actorId: user.id,
      actorRole: user.isAdmin ? "admin" : "doctor",
      action: "alert.acknowledge",
      targetType: "Alert",
      targetId: id,
    });
    return res.status(200).json({ success: true, message: "Alert acknowledged." });
  } catch (err) {
    return serverError(res, err);
  }
};
