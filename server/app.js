import express from "express";
import dotenv from "dotenv";
import cors from "cors";
import morgan from "morgan";
import userRoutes from "./routes/userRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import doctorRoutes from "./routes/doctorRoutes.js";
import healthRoutes from "./routes/healthRoutes.js";
import careRoutes from "./routes/careRoutes.js";
import alertRoutes from "./routes/alertRoutes.js";

// DOTENV CONFIGURATION
dotenv.config();

// REST OBJ
const app = express();

//******** MIDDLEWARE *******/
app.use(cors());
app.use(morgan("dev"));
app.use(express.json());

// HEALTH CHECK
// Prisma connects to the database by itself on the first query,
// so there is no separate "connect" step here any more.
app.use("/api/v1/health", healthRoutes);

//***** MIDDLEWARE ROUTES *****/
app.use("/api/v1/auth", userRoutes);
app.use("/api/v1/admin", adminRoutes);
app.use("/api/v1/doctor", doctorRoutes);
app.use("/api/v1/care", careRoutes);
app.use("/api/v1/alerts", alertRoutes);

export default app;
