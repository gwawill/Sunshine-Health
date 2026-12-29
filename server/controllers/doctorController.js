import prisma from "../lib/db.js";
import cache, { DOCTOR_KEYS, clearDoctorCache } from "../lib/cache.js";
import { legacyDoctor, legacyBooking } from "../lib/legacyShape.js";
import { DOCTOR_SUMMARY_SELECT } from "../lib/assessment.js";
import { NOTIFICATION_PATHS } from "../lib/notificationPaths.js";
import { recentTrends } from "./progressController.js";
import { accessForPatients } from "../lib/careAccess.js";
import { readExpiryDate, checkNpi, ProviderError } from "../lib/providerCheck.js";
import { writeAudit } from "../lib/audit.js";

// Profile fields a doctor may change. Anything else in the form is ignored.
const PROFILE_FIELDS = [
  "firstName",
  "lastName",
  "phoneNumber",
  "website",
  "address",
  "department",
  "specialization",
  "experience",
  "feePerConsultation",
  "timings",
];

// The only statuses a doctor can set by hand.
const ALLOWED_STATUS_CHANGES = ["approved", "rejected"];

// Picks the allowed fields that were sent, as database values.
const readProfileUpdate = (body) => {
  const data = {};
  for (const field of PROFILE_FIELDS) {
    if (body[field] === undefined || body[field] === null) continue;
    if (field === "feePerConsultation") {
      const fee = Number(body[field]);
      if (Number.isFinite(fee)) data[field] = Math.round(fee);
    } else if (field === "timings") {
      if (Array.isArray(body[field])) data[field] = body[field].map(String);
    } else {
      data[field] = String(body[field]);
    }
  }
  return data;
};

//************** GET DOCTOR INFO ***********/
export const getDoctorInfo = async (req, res) => {
  try {
    const doctor = await prisma.doctor.findUnique({
      where: { userId: req.body.userId },
    });
    if (!doctor) {
      return res.status(404).json({
        success: false,
        message: "Doctor not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Doctor data fetched successfully!",
      data: legacyDoctor(doctor),
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error!",
      error: err.message,
    });
  }
};

//************** UPDATE DOCTOR PROFILE ***********/
export const updateDoctorProfile = async (req, res) => {
  try {
    const existing = await prisma.doctor.findUnique({
      where: { userId: req.body.userId },
    });
    //Validation
    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Doctor not found.",
      });
    }

    const doctor = await prisma.doctor.update({
      where: { id: existing.id },
      data: readProfileUpdate(req.body),
    });
    clearDoctorCache();

    //Success res
    return res.status(201).json({
      success: true,
      message: "Doctor Profile Updated!",
      data: legacyDoctor(doctor),
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error!",
      error: err.message,
    });
  }
};

//************** GET DOCTOR BY ID *************/
export const getDoctorById = async (req, res) => {
  try {
    //Cached for 60 seconds (T22). Cleared when any doctor changes.
    const doctorId = String(req.body.doctorId ?? "");
    const doctor = await cache.remember(DOCTOR_KEYS.byId(doctorId), () =>
      prisma.doctor.findUnique({ where: { id: doctorId } })
    );
    //Validation
    if (!doctor) {
      return res.status(404).json({
        success: false,
        message: "Doctor not found.",
      });
    }

    //success
    return res.status(200).json({
      success: true,
      message: "Doctor get by id successfully!",
      data: legacyDoctor(doctor),
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error!",
      error: err.message,
    });
  }
};

// ******** GET DOCTOR APPOINTMENTS *****************/
export const getDoctorAppointments = async (req, res) => {
  try {
    //Get appointments, found through the doctor's user id. This saves one
    //database call per request (T22); the doctor is only looked up when
    //the list is empty, to give the right message.
    const doctorAppointments = await prisma.booking.findMany({
      //An unconfirmed referral is not shown until the patient confirms it (T19).
      where: {
        doctor: { userId: req.body.userId },
        OR: [{ referralConfirmed: null }, { referralConfirmed: true }],
      },
      include: {
        doctor: true,
        user: true,
        //Check-in summary for the doctor (spec story 3). Never the raw answers.
        assessment: { select: DOCTOR_SUMMARY_SELECT },
      },
      //Newest first: the latest appointment time on top. A referral with no
      //time yet (spec B16) comes first, because it waits for the patient.
      orderBy: [{ startAt: { sort: "desc", nulls: "first" } }, { createdAt: "desc" }],
    });
    if (doctorAppointments.length === 0) {
      const doctor = await prisma.doctor.findUnique({
        where: { userId: req.body.userId },
        select: { id: true },
      });
      if (!doctor) {
        return res.status(404).json({
          success: false,
          message: "Doctor not found!",
        });
      }
      return res.status(404).json({
        success: false,
        message: "No appointments found!",
      });
    }

    //Success
    return res.status(200).json({
      success: true,
      message: "Doctor Appointments Fetched Successfully!",
      //The last few scores of each patient, for the trend line (T21)
      data: await (async () => {
        //Only what this doctor may see (spec B12): a former doctor's trend
        //stops at the end of their care, none if they never treated the patient.
        const patientIds = [...new Set(doctorAppointments.map((b) => b.userId))];
        const access = await accessForPatients(prisma, doctorAppointments[0].doctorId, patientIds);
        const trends = await recentTrends(prisma, patientIds, 6, access);
        return doctorAppointments.map((b) => ({ ...legacyBooking(b), trend: trends[b.userId] ?? [] }));
      })(),
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error!",
      error: err.message,
    });
  }
};

// ******** UPDATE APPOINTMENT STATUS *****************/
export const updateAppointmentStatus = async (req, res) => {
  try {
    const { appointmentsId, status } = req.body;

    //A doctor may only accept or reject. Later statuses are set by the app.
    if (!ALLOWED_STATUS_CHANGES.includes(status)) {
      return res.status(422).json({
        success: false,
        message: "Status must be approved or rejected.",
      });
    }

    const appointment = await prisma.booking.findUnique({
      where: { id: appointmentsId },
    });
    if (!appointment) {
      return res.status(404).json({
        success: false,
        message: "Appointment not found",
      });
    }

    //A doctor may only change their own appointments
    const doctor = await prisma.doctor.findUnique({
      where: { userId: req.userId },
      select: { id: true },
    });
    if (!doctor || doctor.id !== appointment.doctorId || appointment.referralConfirmed === false) {
      return res.status(403).json({
        success: false,
        message: "You can only change your own appointments.",
      });
    }

    await prisma.booking.update({
      where: { id: appointment.id },
      data: { status },
    });

    //Push Notification to the patient (appointment approved or rejected)
    await prisma.notification.create({
      data: {
        userId: appointment.userId,
        type: "status-updated",
        message: `Your Appointment has been ${status}`,
        onClickPath: NOTIFICATION_PATHS.PATIENT_APPOINTMENTS,
      },
    });

    //Success
    return res.status(200).json({
      success: true,
      message: "Appointment status updated!",
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error!",
      error: err.message,
    });
  }
};

//************** RENEW THE LICENSE (T27) ***********/
// Body: { licenseExpiresAt: "YYYY-MM-DD" }. The NPI and license number
// cannot change here (they define who the doctor is). A new expiry date
// checks the NPI again and tells the admins, who can look again.
export const renewLicense = async (req, res) => {
  try {
    const doctor = await prisma.doctor.findUnique({ where: { userId: req.userId } });
    if (!doctor) {
      return res.status(404).json({ success: false, message: "Doctor not found." });
    }
    let licenseExpiresAt;
    try {
      licenseExpiresAt = readExpiryDate(req.body?.licenseExpiresAt);
    } catch (err) {
      if (err instanceof ProviderError) return res.status(422).json({ success: false, message: err.message });
      throw err;
    }

    const check = doctor.npi ? await checkNpi(doctor) : {};
    const admins = await prisma.user.findMany({ where: { isAdmin: true }, select: { id: true } });
    const name = `${doctor.firstName} ${doctor.lastName}`;
    const [updated] = await prisma.$transaction([
      prisma.doctor.update({
        where: { id: doctor.id },
        data: { licenseExpiresAt, licenseWarnedFor: null, ...check },
      }),
      prisma.notification.createMany({
        data: admins.map((admin) => ({
          userId: admin.id,
          type: "doctor-license-renewed",
          message: `Dr. ${name} entered a new license expiry date. Please check the license.`,
          data: { doctorId: doctor.id, name },
          onClickPath: NOTIFICATION_PATHS.ADMIN_DOCTORS,
        })),
      }),
    ]);
    clearDoctorCache();
    await writeAudit({ actorId: req.userId, actorRole: "doctor", action: "doctor.license_renew", targetType: "Doctor", targetId: doctor.id });

    return res.status(200).json({
      success: true,
      message: "Thank you. Your new expiry date is saved, and the admin has been told.",
      data: legacyDoctor(updated),
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: "Internal Server Error!" });
  }
};
