import prisma from "../lib/db.js";
import { clearDoctorCache } from "../lib/cache.js";
import { legacyUser, legacyDoctor } from "../lib/legacyShape.js";
import { NOTIFICATION_PATHS } from "../lib/notificationPaths.js";

//************* GET ALL USER **********/
export const getAllUser = async (req, res, next) => {
  try {
    const users = await prisma.user.findMany({
      orderBy: { createdAt: "asc" },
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
      orderBy: { createdAt: "asc" },
    });

    //Success Res
    return res.status(200).json({
      success: true,
      data: doctors.map(legacyDoctor),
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
      data: legacyDoctor(updatedDoctor),
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error!",
      error: err.message,
    });
  }
};
