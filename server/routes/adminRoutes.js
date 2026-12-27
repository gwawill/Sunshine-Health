import express from "express";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { requireRole } from "../middleware/requireRole.js";
import {
  getAllUser,
  getAllDoctor,
  changeAccountStatus,
} from "../controllers/adminController.js";
import {
  getStats,
  getSettings,
  putSettings,
  getAudit,
  getOverdue,
  getOpenAlerts,
} from "../controllers/safetyController.js";

//Router Obj
const router = express.Router();

//Every admin route needs a login AND the admin role
router.use(authMiddleware, requireRole("admin"));

//Get all user
router.get("/getAllUser", getAllUser);

//Get all Doctors
router.get("/getAllDoctors", getAllDoctor);

//Account Status Change
router.post("/changeAccountStatus", changeAccountStatus);

//Safety dashboard (T20)
router.get("/safety/stats", getStats);
router.get("/safety/settings", getSettings);
router.put("/safety/settings", putSettings);
router.get("/safety/audit", getAudit);
router.get("/safety/overdue", getOverdue);
router.get("/safety/alerts", getOpenAlerts);

//Export
export default router;
