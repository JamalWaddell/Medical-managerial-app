import { Router } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { medicalHistory, users } from "../db.js";
import { requireAuth, requireRole } from "../middleware.js";
import { httpError } from "../slots.js";

/* ***********************************************************************
    Patient-written medical history: past and current conditions.

    Patients manage their own history. Doctors, nurses and administrators
    can read any active patient's history (the same rule as medical records).
   *********************************************************************** */

const router = Router();
router.use(requireAuth, requireRole("patient", "staff", "admin"));

const MAX_ENTRIES_PER_PATIENT = 50;

const STATUSES = ["current", "past"];

const entrySchema = z.object({
  condition: z.string().trim().min(1, "Describe the condition").max(120, "Keep the condition under 120 characters"),
  status: z.enum(STATUSES),
  since: z.string().trim().max(60, "Keep the date under 60 characters").default(""),
  details: z.string().trim().max(2000, "Keep the details under 2000 characters").default(""),
});

const shapeEntry = (entry) => ({
  id: entry._id.toString(),
  patientId: entry.patientId.toString(),
  condition: entry.condition,
  status: entry.status,
  since: entry.since ?? "",
  details: entry.details ?? "",
  createdAt: entry.createdAt,
  updatedAt: entry.updatedAt ?? entry.createdAt,
});

const parseId = (id, message) => {
  if (!/^[0-9a-fA-F]{24}$/.test(id)) throw httpError(404, message);
  return new ObjectId(id);
};

// Loads an entry the user may read. Patients only ever see their own.
async function loadEntry(id, user) {
  const filter = { _id: parseId(id, "Medical history entry not found") };
  if (user.role === "patient") filter.patientId = user._id;
  const entry = await medicalHistory().findOne(filter);
  if (!entry) throw httpError(404, "Medical history entry not found");
  return entry;
}

// Only the patient can change their own history.
async function loadOwnEntry(id, user) {
  if (user.role !== "patient") throw httpError(403, "Only the patient can change their medical history");
  return loadEntry(id, user);
}

// GET /medical-history?patientId=: a patient's history. Patients get their own; staff and admins name the patient.
router.get("/", async (req, res, next) => {
  try {
    let patientId = req.user._id;
    if (req.user.role !== "patient") {
      if (typeof req.query.patientId !== "string") throw httpError(400, "Choose a patient");
      patientId = parseId(req.query.patientId, "Patient not found");
    } else if (typeof req.query.patientId === "string" && req.query.patientId !== req.user._id.toString()) {
      throw httpError(403, "You can only view your own medical history");
    }

    const patient = await users().findOne(
      { _id: patientId, role: "patient" },
      { projection: { firstName: 1, lastName: 1, dateOfBirth: 1, gender: 1 } },
    );
    if (!patient) throw httpError(404, "Patient not found");

    const entries = await medicalHistory().find({ patientId }).sort({ status: 1, updatedAt: -1 }).toArray();
    res.json({
      patient: {
        id: patient._id.toString(),
        firstName: patient.firstName,
        lastName: patient.lastName,
        dateOfBirth: patient.dateOfBirth?.toISOString().slice(0, 10) ?? null,
        gender: patient.gender ?? null,
      },
      entries: entries.map(shapeEntry),
    });
  } catch (err) {
    next(err);
  }
});

// POST /medical-history: a patient adds a past or current condition.
router.post("/", requireRole("patient"), async (req, res, next) => {
  try {
    const body = entrySchema.parse(req.body);
    if (await medicalHistory().countDocuments({ patientId: req.user._id }) >= MAX_ENTRIES_PER_PATIENT) {
      throw httpError(409, `You can keep up to ${MAX_ENTRIES_PER_PATIENT} conditions in your history`);
    }
    const now = new Date();
    const entry = { patientId: req.user._id, ...body, createdAt: now, updatedAt: now };
    const { insertedId } = await medicalHistory().insertOne(entry);
    res.status(201).json({ entry: shapeEntry({ ...entry, _id: insertedId }) });
  } catch (err) {
    next(err);
  }
});

// PATCH /medical-history/:id: a patient edits one of their conditions.
router.patch("/:id", async (req, res, next) => {
  try {
    const entry = await loadOwnEntry(req.params.id, req.user);
    const body = entrySchema.partial().refine((value) => Object.keys(value).length > 0, "Nothing to update").parse(req.body);
    const updated = await medicalHistory().findOneAndUpdate(
      { _id: entry._id },
      { $set: { ...body, updatedAt: new Date() } },
      { returnDocument: "after" },
    );
    if (!updated) throw httpError(404, "Medical history entry not found");
    res.json({ entry: shapeEntry(updated) });
  } catch (err) {
    next(err);
  }
});

// DELETE /medical-history/:id: a patient removes a condition.
router.delete("/:id", async (req, res, next) => {
  try {
    const entry = await loadOwnEntry(req.params.id, req.user);
    await medicalHistory().deleteOne({ _id: entry._id });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

export default router;
