import express from "express";
import {
  register,
  login,
  getUserInfo,
  applyDoctor,
  markAllNotificationsAsSeen,
  markNotificationSeen,
  deleteAllSeenNotifications,
  getAllApprovedDoctors,
  bookingAppointment,
  bookingAvailability,
  userAppointments,
  refreshToken,
} from "../controllers/userController.js";
import { authMiddleware } from "../middleware/authMiddleware.js";
import {
  getOAuthProviders,
  startOAuth,
  oauthCallback,
  exchangeOAuthCode,
} from "../controllers/oauthController.js";

//router obj
const router = express.Router();

//***** Create routes ******/
//Register user
router.post("/register", register);

//Login user
router.post("/login", login);

//Sign in with Google or Microsoft (T36, spec B18). No login needed.
router.get("/oauth/providers", getOAuthProviders);
router.get("/oauth/:provider/start", startOAuth);
router.get("/oauth/:provider/callback", oauthCallback);
router.post("/oauth/exchange", exchangeOAuthCode);

//A new login token while the user is active (T30)
router.post("/refresh-token", authMiddleware, refreshToken);

//Get user info (for protected routes)
router.post("/get-user-info", authMiddleware, getUserInfo);

//Mark one notification as seen (when the user opens it)
router.post("/notifications/:id/seen", authMiddleware, markNotificationSeen);

//Apply Doctor (Doctor is now a user so the routes added in user routes)
router.post("/apply-doctor", authMiddleware, applyDoctor);

//Mark all notifications as seen (only your own: the user comes from the token)
router.post(
  "/mark-all-notifications-as-seen",
  authMiddleware,
  markAllNotificationsAsSeen
);

//Delete all seen notifications (only your own: the user comes from the token)
router.post(
  "/delete-all-seen-notifications",
  authMiddleware,
  deleteAllSeenNotifications
);

//Get all approved doctors
router.get("/getAllApprovedDoctors", getAllApprovedDoctors);

//Book Appointment
router.post("/book-appointment", authMiddleware, bookingAppointment);

//Booking availability
router.post("/booking-availability", authMiddleware, bookingAvailability);

//Get appointments
router.get("/user-appointments", authMiddleware, userAppointments);

//export
export default router;
