import { Router } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { appointments, medicalRecords, users } from "../db.js";
import { requireAuth, requireRole } from "../middleware.js";
import { httpError } from "../slots.js";

/* ********************************************************
         Medical records routes for patients and staff      
   ******************************************************** */

const router = Router();

// All routes in this file require the user to be authenticated.
router.use(requireAuth);

//Schema for validating medical record creation and updates.
const recordSchema = z.object({
  patientId: z.string().refine(ObjectId.isValid, "Choose a valid patient"),
  appointmentId: z.string().refine(ObjectId.isValid, "Choose a valid appointment"),
  symptoms: z.string().trim().min(1, "Symptoms are required").max(3000),
  notes: z.string().trim().max(5000),
  treatment: z.string().trim().min(1, "Treatment is required").max(3000),
  medications: z.array(z.string().trim().min(1).max(120)).max(20).optional().default([]),
});

const recordDetailsPipeline = (filter) => [
  { $match: filter },
  { $sort: { dateRecorded: -1 } },
  { $lookup: { from: "users", localField: "patientId", foreignField: "_id", as: "patient" } },
  { $lookup: { from: "users", localField: "staffId", foreignField: "_id", as: "staff" } },
  { $lookup: { from: "appointments", localField: "appointmentId", foreignField: "_id", as: "appointment" } },
  { $unwind: "$patient" },
  { $unwind: "$staff" },
  { $unwind: { path: "$appointment", preserveNullAndEmptyArrays: true } },
  {
    $project: {
      _id: 0,
      id: { $toString: "$_id" },
      patientId: { $toString: "$patientId" },
      staffId: { $toString: "$staffId" },
      appointmentId: { $toString: "$appointmentId" },
      symptoms: 1,
      notes: 1,
      treatment: 1,
      medications: 1,
      dateRecorded: 1,
      updatedAt: 1,
      patient: {
        firstName: "$patient.firstName",
        lastName: "$patient.lastName",
        dateOfBirth: { $dateToString: { format: "%Y-%m-%d", date: "$patient.dateOfBirth" } },
        gender: "$patient.gender",
        phoneNumber: "$patient.phoneNumber",
        emailAddress: "$patient.emailAddress",
        address: "$patient.address",
      },
      staff: { firstName: "$staff.firstName", lastName: "$staff.lastName", staffRole: "$staff.staffRole" },
      appointment: { date: "$appointment.date", time: "$appointment.time", reason: "$appointment.reason" },
    },
  },
];

// Function to determine if a user can view a medical record.
function canView(record, user) {
  return user.role === "admin" ||
    (user.role === "patient" && record.patientId.equals(user._id)) ||
    user.role === "staff";
}

// Helper function to load a medical record by ID, throwing a 404 error if not found.
async function loadRecord(id) {
  if (!ObjectId.isValid(id)) throw httpError(404, "Medical record not found");
  const record = await medicalRecords().findOne({ _id: new ObjectId(id) });
  if (!record) throw httpError(404, "Medical record not found");
  return record;
}

// GET /medical-records: list medical records for the authenticated user.
router.get("/", async (req, res, next) => {
  try {
    const filter = {};
    if (req.user.role === "patient") {
      filter.patientId = req.user._id;
      if (req.query.patientId && req.query.patientId !== req.user._id.toString()) {
        throw httpError(403, "You can only view your own medical records");
      }
    } else if (typeof req.query.patientId === "string") {
      if (!ObjectId.isValid(req.query.patientId)) throw httpError(400, "Invalid patient ID");
      filter.patientId = new ObjectId(req.query.patientId);
    }
    const records = await medicalRecords().aggregate(recordDetailsPipeline(filter)).toArray();
    res.json({ medicalRecords: records });
  } catch (err) {
    next(err);
  }
});

// POST /medical-records: create a new medical record. Only staff can create records.
router.post("/", requireRole("staff"), async (req, res, next) => {
  try {
    const body = recordSchema.parse(req.body);
    if (body.medications.length && req.user.staffRole !== "doctor") {
      throw httpError(403, "Only a doctor can add medication notes to a medical record");
    }
    const patientId = new ObjectId(body.patientId);
    const appointmentId = new ObjectId(body.appointmentId);
    const patient = await users().findOne({ _id: patientId, role: "patient" });
    if (!patient) throw httpError(404, "Patient not found");
    const appointment = await appointments().findOne({
      _id: appointmentId,
      patientId,
      staffId: req.user._id,
      status: "completed",
    });
    if (!appointment) throw httpError(409, "A completed appointment assigned to you is required to create this record");
    if (await medicalRecords().findOne({ appointmentId })) {
      throw httpError(409, "A medical record already exists for this appointment");
    }

    const now = new Date();
    const record = {
      patientId,
      staffId: req.user._id,
      appointmentId,
      symptoms: body.symptoms,
      notes: body.notes,
      dateRecorded: now,
      treatment: body.treatment,
      medications: body.medications,
      createdAt: now,
      updatedAt: now,
    };
    const { insertedId } = await medicalRecords().insertOne(record);
    res.status(201).json({ medicalRecord: { ...record, id: insertedId.toString() } });
  } catch (err) {
    next(err);
  }
});

// GET /medical-records/:id: retrieve a specific medical record by ID.
router.get("/:id", async (req, res, next) => {
  try {
    const record = await loadRecord(req.params.id);
    if (!canView(record, req.user)) throw httpError(404, "Medical record not found");
    const [medicalRecord] = await medicalRecords()
      .aggregate(recordDetailsPipeline({ _id: record._id }))
      .toArray();
    if (!medicalRecord) throw httpError(404, "Medical record not found");
    res.json({ medicalRecord });
  } catch (err) {
    next(err);
  }
});

// PATCH /medical-records/:id: update a specific medical record by ID. Only the staff member who created the record or an admin can update it.
router.patch("/:id", requireRole("staff", "admin"), async (req, res, next) => {
  try {
    const body = z.object({
      symptoms: z.string().trim().min(1).max(3000).optional(),
      notes: z.string().trim().max(5000).optional(),
      treatment: z.string().trim().min(1).max(3000).optional(),
      medications: z.array(z.string().trim().min(1).max(120)).max(20).optional(),
    }).refine((value) => Object.keys(value).length > 0, "Provide at least one field to update").parse(req.body);
    if (body.medications && req.user.staffRole !== "doctor") {
      throw httpError(403, "Only a doctor can update medication notes on a medical record");
    }
    const record = await loadRecord(req.params.id);
    if (req.user.role !== "admin" && !record.staffId.equals(req.user._id)) {
      throw httpError(403, "Only the staff member who created this record can update it");
    }
    const updated = await medicalRecords().findOneAndUpdate(
      { _id: record._id },
      { $set: { ...body, updatedAt: new Date() } },
      { returnDocument: "after" },
    );
    if (!updated) throw httpError(404, "Medical record not found");
    res.json({ medicalRecord: updated });
  } catch (err) {
    next(err);
  }
});

// DELETE /medical-records/:id: delete a specific medical record by ID. Only the staff member who created the record or an admin can delete it.
router.delete("/:id", requireRole("staff", "admin"), async (req, res, next) => {
  try {
    const record = await loadRecord(req.params.id);
    if (req.user.role !== "admin" && !record.staffId.equals(req.user._id)) {
      throw httpError(403, "Only the staff member who created this record can delete it");
    }
    await medicalRecords().deleteOne({ _id: record._id });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

export default router;
