import express from "express";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { requireRole } from "../middleware/requireRole.js";
import {
  getAllUser,
  getAllDoctor,
  changeAccountStatus,
} from "../controllers/adminController.js";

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

//Export
export default router;
