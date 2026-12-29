import prisma from "../lib/db.js";
import { clearDoctorCache } from "../lib/cache.js";
import { legacyUser, adminDoctor } from "../lib/legacyShape.js";
import { checkNpi } from "../lib/providerCheck.js";
import { writeAudit } from "../lib/audit.js";
import { NOTIFICATION_PATHS } from "../lib/notificationPaths.js";

//************* GET ALL USER **********/
export const getAllUser = async (req, res, next) => {
  try {
    const users = await prisma.user.findMany({
      orderBy: { createdAt: "desc" }, // newest first
    });

    //Success res (legacyUser hides the password)
    return res.status(200).json({
      success: true,
      data: users.map((user) => legacyUser(user)),
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error!",
      error: err.message,
    });
  }
};

//**************** GET ALL DOCTORS *************/
export const getAllDoctor = async (req, res, next) => {
  try {
    const doctors = await prisma.doctor.findMany({
      orderBy: { createdAt: "desc" }, // newest first
    });

    //Success Res
    return res.status(200).json({
      success: true,
      //With the NPI check result (T27): the admin only
      data: doctors.map(adminDoctor),
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error!",
      error: err.message,
    });
  }
};

//********* CHANGE ACCOUNT STATUS (DOCTOR ACCOUNT) ********/
export const changeAccountStatus = async (req, res) => {
  try {
    const { doctorId, status } = req.body;

    const doctor = await prisma.doctor.findUnique({ where: { id: doctorId } });
    if (!doctor) {
      return res.status(404).json({
        success: false,
        message: "Doctor not found.",
      });
    }

    //Save the status, the user's doctor flag and the notification together
    const [updatedDoctor] = await prisma.$transaction([
      prisma.doctor.update({
        where: { id: doctor.id },
        data: { status },
      }),
      prisma.user.update({
        where: { id: doctor.userId },
        data: { isDoctor: status === "approved" },
      }),
      prisma.notification.create({
        data: {
          userId: doctor.userId,
          type: "doctor-account-request-updated",
          message: `Your doctor account request has ${status}.`,
          onClickPath: NOTIFICATION_PATHS.NOTIFICATIONS,
        },
      }),
    ]);
    //The doctors list may have changed (T22)
    clearDoctorCache();

    //Success res
    return res.status(201).json({
      success: true,
      message: "Account status updated!",
      data: adminDoctor(updatedDoctor),
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error!",
      error: err.message,
    });
  }
};

//********* CHECK A DOCTOR'S NPI AGAIN (T27) ********/
// Asks the public NPI Registry again, for example after it was down.
export const recheckDoctorNpi = async (req, res) => {
  try {
    const doctorId = String(req.params.id ?? "");
    const doctor = /^[0-9a-f-]{36}$/i.test(doctorId)
      ? await prisma.doctor.findUnique({ where: { id: doctorId } })
      : null;
    if (!doctor) {
      return res.status(404).json({ success: false, message: "Doctor not found." });
    }
    if (!doctor.npi) {
      return res.status(409).json({ success: false, message: "This doctor applied before NPI checks, so there is no NPI to check." });
    }

    const check = await checkNpi(doctor);
    const updated = await prisma.doctor.update({ where: { id: doctor.id }, data: check });
    clearDoctorCache();
    await writeAudit({ actorId: req.userId, actorRole: "admin", action: "doctor.npi_check", targetType: "Doctor", targetId: doctor.id });

    return res.status(200).json({
      success: true,
      message: check.npiCheck === "match" ? "The NPI matches." : check.npiCheckNote,
      data: adminDoctor(updated),
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: "Internal Server Error!" });
  }
};
