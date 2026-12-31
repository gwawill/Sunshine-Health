import moment from "moment";
import validator from "validator";
import prisma from "../lib/db.js";
import {
  legacyUser,
  legacyDoctor,
  legacyBooking,
} from "../lib/legacyShape.js";
import { windowFromForm, InvalidTimeError } from "../lib/appointmentTime.js";
import { passwordProblem, hashPassword, passwordMatches } from "../lib/password.js";
import { NOTIFICATION_PATHS } from "../lib/notificationPaths.js";
import { needsQuestions } from "../lib/nextVisit.js";
import cache, { DOCTOR_KEYS, clearDoctorCache } from "../lib/cache.js";
import { signSessionToken, sessionInfo } from "../lib/session.js";
import { readProviderForm, checkNpi, ProviderError, bookableDoctorWhere, licenseExpired } from "../lib/providerCheck.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Fields a doctor fills in when applying. Only these are saved.
const DOCTOR_FIELDS = [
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

// Turns the form values into database values.
// Returns null if a field is missing.
const readDoctorForm = (body) => {
  for (const field of DOCTOR_FIELDS) {
    if (body[field] === undefined || body[field] === null || body[field] === "") {
      return null;
    }
  }
  const fee = Number(body.feePerConsultation);
  if (!Number.isFinite(fee)) return null;
  return {
    firstName: String(body.firstName),
    lastName: String(body.lastName),
    phoneNumber: String(body.phoneNumber),
    website: String(body.website),
    address: String(body.address),
    department: String(body.department),
    specialization: String(body.specialization),
    experience: String(body.experience),
    feePerConsultation: Math.round(fee),
    timings: Array.isArray(body.timings) ? body.timings.map(String) : [],
  };
};

// Loads a user with notifications, in the old shape.
const loadLegacyUser = async (userId) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { notifications: true },
  });
  return user ? legacyUser(user, user.notifications) : null;
};

//*************** MARK ONE NOTIFICATION AS SEEN **********/
// POST /auth/notifications/:id/seen. Only the user's own notification.
// Answers with the user in the old shape, so the bell count updates.
export const markNotificationSeen = async (req, res) => {
  try {
    const { id } = req.params;
    const notification = UUID_PATTERN.test(String(id))
      ? await prisma.notification.findUnique({ where: { id }, select: { userId: true, seen: true } })
      : null;
    // Same answer for "not found" and "not yours".
    if (!notification || notification.userId !== req.userId) {
      return res.status(404).json({ success: false, message: "Notification not found." });
    }
    if (!notification.seen) {
      await prisma.notification.update({ where: { id }, data: { seen: true } });
    }
    return res.status(200).json({
      success: true,
      message: "Notification marked as seen.",
      data: await loadLegacyUser(req.userId),
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: "Internal Server Error!", error: err.message });
  }
};

//*************** USER REGISTER **********/
export const register = async (req, res, next) => {
  try {
    const { name, email, password } = req.body;

    //Validation
    if (
      typeof name !== "string" ||
      typeof email !== "string" ||
      !name.trim() ||
      !email ||
      !password
    ) {
      return res.status(422).json({
        message: "Please provide all fields!",
        success: false,
      });
    }
    if (!validator.isEmail(email)) {
      return res.status(422).json({
        message: "Please provide a valid email!",
        success: false,
      });
    }
    //Password validation: one rule for the whole app (lib/password.js)
    const problem = passwordProblem(password);
    if (problem) {
      return res.status(422).json({
        message: problem,
        success: false,
      });
    }

    //Check existing user
    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      return res.status(400).json({
        message: "User Already Exists!",
        success: false,
      });
    }

    //Hash Password
    const hashedPassword = await hashPassword(password);

    //Register user. Only these three fields come from the form.
    const user = await prisma.user.create({
      data: { name, email, password: hashedPassword },
    });
    return res.status(201).json({
      user: legacyUser(user),
      success: true,
    });
  } catch (err) {
    return res.status(500).json({
      message: "Internal Server Error!",
      success: false,
      error: err.message,
    });
  }
};

//*************** USER LOGIN **********/
export const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    //Validation. No strength rule here: that belongs to register only.
    //A wrong password simply fails the check below.
    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !email ||
      !password
    ) {
      return res.status(422).json({
        message: "Please provide all fields!",
        success: false,
      });
    }

    //Check user is exist or not
    const getUser = await prisma.user.findUnique({ where: { email } });
    if (!getUser) {
      return res.status(404).json({
        message: "Invalid Credentials!",
        success: false,
      });
    }

    //Password match. An account made with Google or Microsoft has no
    //password (spec B18): it gets the same answer as a wrong one.
    const comparePassword = await passwordMatches(password, getUser.password);
    if (!comparePassword) {
      return res.status(400).json({
        message: "Incorrect Password, Please check again...",
        success: false,
      });
    }

    //Generate token. It works for 30 minutes; the website gets a new one
    //while the user is active (T30, spec B13).
    const token = signSessionToken(getUser.id);

    //Login success
    return res.status(200).json({
      success: true,
      token,
      ...sessionInfo(),
    });
  } catch (err) {
    return res.status(500).json({
      message: "Internal Server Error!",
      success: false,
      error: err.message,
    });
  }
};

//********* GET USER INFO (FOR PROTECTED ROUTES) ******/
export const getUserInfo = async (req, res, next) => {
  try {
    const user = await loadLegacyUser(req.body.userId);
    if (!user) {
      return res.status(404).json({
        message: "User doesn't exists!",
        success: false,
      });
    }

    //Success response
    return res.status(200).json({
      success: true,
      data: user,
    });
  } catch (err) {
    return res.status(500).json({
      message: "Internal Server Error!",
      success: false,
      error: err.message,
    });
  }
};

//************* APPLY DOCTOR ACCOUNT **************/
export const applyDoctor = async (req, res, next) => {
  try {
    const data = readDoctorForm(req.body);
    if (!data) {
      return res.status(422).json({
        message: "Please provide all fields!",
        success: false,
      });
    }

    //Proof of a real licensed provider: NPI and state license (T27)
    let provider;
    try {
      provider = readProviderForm(req.body);
    } catch (err) {
      if (err instanceof ProviderError) {
        return res.status(422).json({ message: err.message, success: false });
      }
      throw err;
    }

    //One doctor application per user
    const userId = req.body.userId;
    const existing = await prisma.doctor.findUnique({ where: { userId } });
    if (existing) {
      return res.status(400).json({
        message: "You have already applied for a doctor account!",
        success: false,
      });
    }

    //One account per NPI
    const npiUsed = await prisma.doctor.findUnique({ where: { npi: provider.npi }, select: { id: true } });
    if (npiUsed) {
      return res.status(400).json({
        message: "This NPI is already used by another account.",
        success: false,
      });
    }

    //Ask the public NPI Registry. Never fails: a problem is saved as "error"
    //and the admin can check again.
    const check = await checkNpi({ ...provider, lastName: data.lastName });

    //Add doctor
    let newDoctor;
    try {
      newDoctor = await prisma.doctor.create({
        data: { ...data, ...provider, ...check, userId },
      });
    } catch (err) {
      //P2002: the same NPI was saved a moment ago by another request.
      if (err?.code === "P2002") {
        return res.status(400).json({ message: "This NPI is already used by another account.", success: false });
      }
      throw err;
    }
    clearDoctorCache();

    //Push notification to every admin
    const admins = await prisma.user.findMany({
      where: { isAdmin: true },
      select: { id: true },
    });
    if (admins.length > 0) {
      await prisma.notification.createMany({
        data: admins.map((admin) => ({
          userId: admin.id,
          type: "new-doctor-request",
          message: `${newDoctor.firstName} ${newDoctor.lastName} has applied for a doctor account!`,
          data: {
            doctorId: newDoctor.id,
            name: newDoctor.firstName + " " + newDoctor.lastName,
          },
          onClickPath: NOTIFICATION_PATHS.ADMIN_DOCTORS,
        })),
      });
    }

    //Response
    return res.status(201).json({
      message: "Doctor Account Applied Successfully!",
      success: true,
    });
  } catch (err) {
    return res.status(500).json({
      message: "Internal Server Error!",
      success: false,
      error: err.message,
    });
  }
};

//************ MARK ALL NOTIFICATIONS AS SEEN *******************/
export const markAllNotificationsAsSeen = async (req, res, next) => {
  try {
    const userId = req.body.userId;
    await prisma.notification.updateMany({
      where: { userId, seen: false },
      data: { seen: true },
    });

    const updatedUser = await loadLegacyUser(userId);
    return res.status(200).json({
      success: true,
      message: "All notifications marked as seen!",
      data: updatedUser,
    });
  } catch (err) {
    return res.status(500).json({
      message: "Internal Server Error!",
      success: false,
      error: err.message,
    });
  }
};

//************ DELETE ALL SEEN NOTIFICATIONS *******************/
export const deleteAllSeenNotifications = async (req, res, next) => {
  try {
    const userId = req.body.userId;
    await prisma.notification.deleteMany({
      where: { userId, seen: true },
    });

    const updatedUser = await loadLegacyUser(userId);
    return res.status(200).json({
      success: true,
      message: "All seen notifications deleted!",
      data: updatedUser,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error!",
      error: err.message,
    });
  }
};

//************** GET ALL APPROVED DOCTORS ***********/
export const getAllApprovedDoctors = async (req, res) => {
  try {
    //Cached for 60 seconds (T22). Cleared when any doctor changes.
    const doctors = await cache.remember(DOCTOR_KEYS.approvedList, () =>
      //Approved, and the license has not expired (T27)
      prisma.doctor.findMany({
        where: bookableDoctorWhere(),
        orderBy: { createdAt: "asc" },
      })
    );

    //success res
    return res.status(200).json({
      success: true,
      message: "Doctor list fetched successfully!",
      //A license can expire while the list is cached, so check again here.
      data: doctors.filter((d) => !licenseExpired(d)).map(legacyDoctor),
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error!",
      error: err.message,
    });
  }
};

//************** BOOK APPOINTMENTS ***********/
export const bookingAppointment = async (req, res) => {
  try {
    let { doctorId, date, time, assessmentId } = req.body;
    if (!date || !time) {
      return res.status(422).json({
        success: false,
        message: "Please select date and time!",
      });
    }

    //Real start and end time (design 5.3). Refuses a date or time it cannot read.
    let window;
    try {
      window = windowFromForm(date, time);
    } catch (err) {
      if (err instanceof InvalidTimeError) {
        return res.status(422).json({ success: false, message: err.message });
      }
      throw err;
    }

    //Every booking needs a valid assessment of this patient (spec story 1)
    const assessment = UUID_PATTERN.test(String(assessmentId))
      ? await prisma.assessment.findFirst({
          where: {
            id: assessmentId,
            patientId: req.userId,
            validUntil: { gt: new Date() },
          },
          select: { id: true },
        })
      : null;
    if (!assessment) {
      return res.status(422).json({
        success: false,
        message: "Please complete the assessment before booking.",
      });
    }

    //Load the doctor and the patient from the database
    const doctor = UUID_PATTERN.test(String(doctorId))
      ? await prisma.doctor.findUnique({ where: { id: doctorId } })
      : null;
    if (!doctor) {
      return res.status(404).json({
        success: false,
        message: "Doctor not found.",
      });
    }

    //Only approved doctors with a license that has not expired (T27)
    if (doctor.status !== "approved" || licenseExpired(doctor)) {
      return res.status(422).json({
        success: false,
        message: "This doctor cannot take new bookings right now.",
      });
    }

    //A doctor may book other doctors, but never themselves.
    //Otherwise they would review their own check-in and get their own alerts.
    if (doctor.userId === req.userId) {
      return res.status(422).json({
        success: false,
        message: "You cannot book an appointment with yourself.",
      });
    }

    const patient = await prisma.user.findUnique({
      where: { id: req.body.userId },
    });

    //Change date and time to ISO String (same format as before) for check availability
    date = moment(date, "DD-MM-YYYY").toISOString();
    time = moment(time, "HH:mm").toISOString();

    //Add booking
    await prisma.booking.create({
      data: {
        userId: req.body.userId,
        doctorId: doctor.id,
        date,
        time,
        status: "pending",
        assessmentId: assessment.id,
        startAt: window.startAt,
        endAt: window.endAt,
      },
    });

    //Push notification to the doctor
    await prisma.notification.create({
      data: {
        userId: doctor.userId,
        type: "New-Booking-Request",
        message: `A new appointment booking request from ${patient?.name}`,
        onClickPath: NOTIFICATION_PATHS.DOCTOR_APPOINTMENTS,
      },
    });

    return res.status(200).json({
      success: true,
      message: "Appointment booking successfully!",
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error!",
      error: err.message,
    });
  }
};

//************** BOOK AVAILABILITY ***********/
export const bookingAvailability = async (req, res) => {
  try {
    const { doctorId, date, time } = req.body;

    //Only approved doctors with a license that has not expired (T27)
    const doctor = UUID_PATTERN.test(String(doctorId))
      ? await prisma.doctor.findUnique({ where: { id: doctorId }, select: { status: true, licenseExpiresAt: true } })
      : null;
    if (!doctor || doctor.status !== "approved" || licenseExpired(doctor)) {
      return res.status(422).json({
        success: false,
        message: "This doctor cannot take new bookings right now.",
      });
    }

    const isoDate = moment(date, "DD-MM-YYYY").toISOString();
    const isoTime = moment(time, "HH:mm").toISOString();
    const fromTime = moment(isoTime).subtract(1, "hours").toISOString();
    const toTime = moment(isoTime).add(1, "hours").toISOString();

    //ISO strings sort like times, so text comparison works here
    const count = await prisma.booking.count({
      where: {
        doctorId,
        date: isoDate,
        time: { gte: fromTime, lte: toTime },
      },
    });

    if (count > 0) {
      return res.status(200).json({
        success: false,
        message: "Appointment not available at this time",
      });
    } else {
      return res.status(200).json({
        success: true,
        message: "Appointment available, you can book now!",
      });
    }
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error!",
      error: err.message,
    });
  }
};

//************** GET USER APPOINTMENTS ***********/
export const userAppointments = async (req, res) => {
  try {
    const appointments = await prisma.booking.findMany({
      where: { userId: req.body.userId },
      include: { doctor: true, user: true, assessment: { select: { id: true, validUntil: true } } },
      //Newest first: the latest appointment time on top. A referral with no
      //time yet (spec B16) comes first, because it waits for the patient.
      orderBy: [{ startAt: { sort: "desc", nulls: "first" } }, { createdAt: "desc" }],
    });

    //Success res
    return res.status(200).json({
      success: true,
      message: "User Appointments Fetched Successfully!",
      //needsQuestions: the answers will be too old at the visit (T19)
      data: appointments.map((b) => ({ ...legacyBooking(b), needsQuestions: needsQuestions(b) })),
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error!",
      error: err.message,
    });
  }
};

//************** A NEW LOGIN TOKEN FOR AN ACTIVE USER (T30) ***********/
// The website calls this while the user is active, before the old token
// ends. An ended or broken token cannot get a new one (authMiddleware).
export const refreshToken = async (req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.userId }, select: { id: true } });
    if (!user) {
      return res.status(401).json({ success: false, message: "Your session has ended. Please log in again." });
    }
    return res.status(200).json({ success: true, token: signSessionToken(user.id), ...sessionInfo() });
  } catch (err) {
    return res.status(500).json({ success: false, message: "Internal Server Error!" });
  }
};
