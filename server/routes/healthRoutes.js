import express from "express";
import { getHealth } from "../controllers/healthController.js";

//Router obj
const router = express.Router();

//Health check (no login)
router.get("/", getHealth);

//Export
export default router;
