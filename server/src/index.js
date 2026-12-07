import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import { config } from "./config.js";
import { connectDb } from "./db.js";
import { errorHandler } from "./middleware.js";
import adminRoutes from "./routes/admin.js";
import appointmentRoutes from "./routes/appointments.js";
import authRoutes from "./routes/auth.js";
import medicalHistoryRoutes from "./routes/medical-history.js";
import medicalRecordRoutes from "./routes/medical-records.js";
import medicationRequestRoutes from "./routes/medication-requests.js";
import medicineRoutes from "./routes/medicines.js";
import messageRoutes from "./routes/messages.js";
import paymentRoutes from "./routes/payments.js";
import patientRoutes from "./routes/patients.js";
import prescriptionRoutes from "./routes/prescriptions.js";
import refillRoutes from "./routes/refills.js";
import staffRoutes from "./routes/staff.js";

/* *******************************************
      Connect to database and start server    
   ******************************************* */

const app = express();

// Behind a hosting provider's proxy (e.g. Render), trust its forwarded client address
// so rate limiting counts each real user rather than the proxy.
if (process.env.TRUST_PROXY) app.set("trust proxy", Number(process.env.TRUST_PROXY) || 1);

// Enable CORS for all routes and parse incoming JSON requests with a size limit of 20kb.
app.use(cors());
app.use(express.json({ limit: "20kb" }));

// Health check endpoint to verify that the server is running and responsive.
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
// Mount the various route handlers for different parts of the application.
app.use("/api/staff", staffRoutes);
app.use("/api/appointments", appointmentRoutes);
app.use("/api/medical-records", medicalRecordRoutes);
app.use("/api/medical-history", medicalHistoryRoutes);
app.use("/api/patients", patientRoutes);
app.use("/api/prescriptions", prescriptionRoutes);
app.use("/api/refill-requests", refillRoutes);
app.use("/api/medication-requests", medicationRequestRoutes);
app.use("/api/medicines", medicineRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/admin", adminRoutes);

// Catch-all route for handling 404 Not Found errors for any undefined routes.
app.use((_req, res) => res.status(404).json({ error: "Not found" }));
app.use(errorHandler);

// Start the server after successfully connecting to the database.
await connectDb();
app.listen(config.port, () => {
  console.log(`Clinix API listening on http://localhost:${config.port}`);
});
