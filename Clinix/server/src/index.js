import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import { config } from "./config.js";
import { connectDb } from "./db.js";
import { errorHandler } from "./middleware.js";
import appointmentRoutes from "./routes/appointments.js";
import authRoutes from "./routes/auth.js";
import staffRoutes from "./routes/staff.js";

const app = express();
app.use(cors());
app.use(express.json({ limit: "20kb" }));

app.get("/api/health", (_req, res) => res.json({ ok: true }));

// Slow down password guessing and signup spam.
app.use(
  "/api/auth",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 50,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many attempts, try again in a few minutes" },
  }),
  authRoutes,
);
app.use("/api/staff", staffRoutes);
app.use("/api/appointments", appointmentRoutes);

app.use((_req, res) => res.status(404).json({ error: "Not found" }));
app.use(errorHandler);

await connectDb();
app.listen(config.port, () => console.log(`Clinix API listening on http://localhost:${config.port}`));
