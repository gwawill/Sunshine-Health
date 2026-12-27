import prisma from "../lib/db.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS = 24 * 60 * 60 * 1000;

const serverError = (res, err) =>
  res.status(500).json({ success: false, message: "Internal Server Error!", error: err.message });

// "2027-01-15" for a stored date (dates are saved as UTC midnight).
const dayString = (date) => new Date(date).toISOString().slice(0, 10);

// The day the patient ticked, as sent by their browser ("YYYY-MM-DD").
// It must be a real date within one day of the server's date, so a
// different time zone works, but nobody ticks next week.
export const readTickDay = (value, now = new Date()) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const day = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(day.getTime()) || dayString(day) !== value) return null;
  const today = new Date(`${dayString(now)}T00:00:00Z`);
  return Math.abs(day - today) <= DAY_MS ? day : null;
};

//************** PATIENT: MY CURRENT PLAN ***********/
// Only an approved plan is ever shown (FR-016). null if there is none yet.
export const getMyPlan = async (req, res) => {
  try {
    const plan = await prisma.treatmentPlan.findFirst({
      where: { patientId: req.userId, status: "approved" },
      orderBy: { version: "desc" },
      include: {
        tasks: { orderBy: { sortOrder: "asc" } },
        doctor: { select: { firstName: true, lastName: true, specialization: true } },
      },
    });
    if (!plan) return res.status(200).json({ success: true, data: null });

    return res.status(200).json({
      success: true,
      data: {
        id: plan.id,
        version: plan.version,
        approvedAt: plan.approvedAt,
        doctor: plan.doctor,
        goals: plan.goals,
        careSteps: plan.careSteps,
        warningSigns: plan.warningSigns,
        nextAppointmentDate: plan.nextAppointmentDate,
        tasks: plan.tasks.map((t) => ({ id: t.id, text: t.text, doneDates: t.doneDates.map(dayString) })),
      },
    });
  } catch (err) {
    return serverError(res, err);
  }
};

//************** PATIENT: TICK A TASK FOR A DAY ***********/
// Body: { date: "YYYY-MM-DD" (the patient's today), done: true | false }
// Only tasks of the patient's own current plan.
export const tickTask = async (req, res) => {
  try {
    const { taskId } = req.params;
    const { date, done } = req.body ?? {};
    const day = readTickDay(date);
    if (!day || typeof done !== "boolean") {
      return res.status(422).json({ success: false, message: "Please send today's date and done (true or false)." });
    }
    const task = UUID_PATTERN.test(String(taskId))
      ? await prisma.planTask.findUnique({
          where: { id: taskId },
          select: { id: true, doneDates: true, plan: { select: { patientId: true, status: true } } },
        })
      : null;
    // Same answer for "not found" and "not yours": no hints to strangers.
    if (!task || task.plan.patientId !== req.userId) {
      return res.status(404).json({ success: false, message: "Task not found." });
    }
    if (task.plan.status !== "approved") {
      return res.status(409).json({ success: false, message: "This plan was replaced by a newer one." });
    }

    const key = dayString(day);
    const days = new Set(task.doneDates.map(dayString));
    if (done) days.add(key);
    else days.delete(key);
    const doneDates = [...days].sort().map((d) => new Date(`${d}T00:00:00Z`));
    // A plain list (not { set: [...] }): see lib/fieldCrypto.js.
    await prisma.planTask.update({ where: { id: task.id }, data: { doneDates } });

    return res.status(200).json({
      success: true,
      message: done ? "Well done!" : "Unticked.",
      data: { id: task.id, doneDates: doneDates.map(dayString) },
    });
  } catch (err) {
    return serverError(res, err);
  }
};
