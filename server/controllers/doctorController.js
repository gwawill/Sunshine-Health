import prisma from "../lib/db.js";
import { legacyDoctor, legacyBooking } from "../lib/legacyShape.js";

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
    const doctor = await prisma.doctor.findUnique({
      where: { id: req.body.doctorId },
    });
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
    //Get doctor
    const doctor = await prisma.doctor.findUnique({
      where: { userId: req.body.userId },
    });
    if (!doctor) {
      return res.status(404).json({
        success: false,
        message: "Doctor not found!",
      });
    }

    //Get appointments
    const doctorAppointments = await prisma.booking.findMany({
      where: { doctorId: doctor.id },
      include: { doctor: true, user: true },
      orderBy: { createdAt: "asc" },
    });
    if (doctorAppointments.length === 0) {
      return res.status(404).json({
        success: false,
        message: "No appointments found!",
      });
    }

    //Success
    return res.status(200).json({
      success: true,
      message: "Doctor Appointments Fetched Successfully!",
      data: doctorAppointments.map(legacyBooking),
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
    const appointment = await prisma.booking.findUnique({
      where: { id: appointmentsId },
    });
    if (!appointment) {
      return res.status(404).json({
        success: false,
        message: "Appointment not found",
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
        onClickPath: "doctor-appointments",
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
