import express from "express";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { listAlerts, acknowledgeAlert } from "../controllers/alertController.js";

// Alerts (design 9.3). For doctors and admins; each sees only their own.
const router = express.Router();
router.use(authMiddleware);

//My alerts
router.get("/", listAlerts);

//Acknowledge one ("I have seen it")
router.post("/:id/acknowledge", acknowledgeAlert);

export default router;
