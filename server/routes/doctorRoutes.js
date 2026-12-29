import express from "express";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { requireRole } from "../middleware/requireRole.js";
import {
  getDoctorInfo,
  updateDoctorProfile,
  getDoctorById,
  getDoctorAppointments,
  updateAppointmentStatus,
  renewLicense,
} from "../controllers/doctorController.js";

//Router obj
const router = express.Router();

//Get doctor info by doctor ID
router.post("/get-doctor-info", authMiddleware, getDoctorInfo);

//Update doctor pofile
router.post("/update-profile", authMiddleware, updateDoctorProfile);

//Enter a new license expiry date (T27)
router.post("/renew-license", authMiddleware, renewLicense);

//Get Doctor By Id
router.post("/getDoctorById", authMiddleware, getDoctorById);

//Get Appointments of Doctor
router.get("/doctor-appointments", authMiddleware, getDoctorAppointments);

//Appointment status update (doctors only, and only their own bookings)
router.post(
  "/updateAppointmentStatus",
  authMiddleware,
  requireRole("doctor"),
  updateAppointmentStatus
);

//Export
export default router;
