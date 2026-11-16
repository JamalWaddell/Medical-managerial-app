/* *******************************************
          Medication Request Routes
   ******************************************* */

import { Router } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { medicationRequests, medicines, users } from "../db.js";
import { requireAuth, requireRole } from "../middleware.js";
import { assertItemsAvailable, insertPrescription, objectIdString, shapeMedicine } from "../prescription-helpers.js";
import { httpError } from "../slots.js";

const router = Router();
router.use(requireAuth, requireRole("patient", "staff"));

// Limits request listings to the patient's records or reviewable staff requests.
function scopeFor(user) {
  if (user.role === "patient") return { patientId: user._id };
  if (user.role === "staff") return { $or: [{ status: "pending" }, { staffId: user._id }] };
  return {};
}

// Converts a medication request into its public API representation.
function shapeRequest(row, medicine, patient) {
  return {
    id: row._id.toString(),
    patientId: row.patientId.toString(),
    medicineId: row.medicineId.toString(),
    medicine: shapeMedicine(medicine),
    patient: patient ? {
      id: patient._id.toString(),
      firstName: patient.firstName,
      lastName: patient.lastName,
    } : null,
    quantity: row.quantity,
    note: row.note,
    status: row.status,
    resolvedAt: row.reviewedAt ?? null,
    responseNote: row.responseNote ?? "",
    prescriptionId: row.prescriptionId?.toString() ?? null,
    createdAt: row.createdAt,
  };
}

// Loads a medication request by ID or returns a not-found error.
async function loadRequest(id) {
  if (!ObjectId.isValid(id)) throw httpError(404, "Medication request not found");
  const request = await medicationRequests().findOne({ _id: new ObjectId(id) });
  if (!request) throw httpError(404, "Medication request not found");
  return request;
}

// Lists medication requests visible to the signed-in user.
router.get("/", async (req, res, next) => {
  try {
    const rows = await medicationRequests().find(scopeFor(req.user)).sort({ createdAt: -1 }).toArray();
    const medicineIds = [...new Set(rows.map((row) => row.medicineId.toString()))].map((id) => new ObjectId(id));
    const inventory = await medicines().find({ _id: { $in: medicineIds } }).toArray();
    const patientIds = [...new Set(rows.map((row) => row.patientId.toString()))].map((id) => new ObjectId(id));
    const patients = await users().find({ _id: { $in: patientIds } }).project({ firstName: 1, lastName: 1 }).toArray();
    const medicineById = new Map(inventory.map((medicine) => [medicine._id.toString(), medicine]));
    const patientById = new Map(patients.map((patient) => [patient._id.toString(), patient]));
    res.json({
      medicationRequests: rows.map((row) => shapeRequest(
        row,
        medicineById.get(row.medicineId.toString()) ?? null,
        patientById.get(row.patientId.toString()),
      )),
    });
  } catch (err) {
    next(err);
  }
});

// Validates and records a patient's request for additional medication.
router.post("/", async (req, res, next) => {
  try {
    if (req.user.role !== "patient") throw httpError(403, "Only patients can request medication");
    const body = z.object({
      medicineId: objectIdString("Choose a valid medicine"),
      quantity: z.number().int().min(1).max(99),
      note: z.string().trim().max(300).default(""),
    }).parse(req.body);
    const medicine = await medicines().findOne({ _id: new ObjectId(body.medicineId) });
    if (!medicine) throw httpError(404, "Medicine not found");
    const patient = await users().findOne({ _id: req.user._id, role: "patient" });
    if (!patient) throw httpError(404, "Patient not found");

    const now = new Date();
    const row = {
      patientId: req.user._id,
      medicineId: medicine._id,
      quantity: body.quantity,
      note: body.note,
      status: "pending",
      createdAt: now,
      updatedAt: now,
    };
    const { insertedId } = await medicationRequests().insertOne(row);
    res.status(201).json({ medicationRequest: shapeRequest({ ...row, _id: insertedId }, medicine, patient) });
  } catch (err) {
    next(err);
  }
});

// Reviews a pending request and creates a prescription when approved.
router.patch("/:id", async (req, res, next) => {
  try {
    if (req.user.role !== "staff" && req.user.role !== "admin") {
      throw httpError(403, "Only medical staff can review medication requests");
    }
    const body = z.object({
      status: z.enum(["approved", "denied"]),
      responseNote: z.string().trim().max(300).default(""),
    }).parse(req.body);
    const request = await loadRequest(req.params.id);
    if (request.status !== "pending") throw httpError(409, "This medication request has already been reviewed");

    let medicine;
    if (body.status === "approved") {
      medicine = await medicines().findOne({ _id: request.medicineId });
      if (!medicine) throw httpError(404, "Medicine not found");
      await assertItemsAvailable([{ medicineId: medicine._id, quantity: request.quantity }]);
    }

    const now = new Date();
    const claimed = await medicationRequests().updateOne(
      { _id: request._id, status: "pending" },
      { $set: { status: body.status, staffId: req.user._id, responseNote: body.responseNote, reviewedAt: now, updatedAt: now } },
    );
    if (!claimed.matchedCount) throw httpError(409, "This medication request was just reviewed; refresh and try again");

    if (body.status === "approved") {
      try {
        const prescription = await insertPrescription({
          patientId: request.patientId,
          staffId: req.user._id,
          items: [{
            medicineId: medicine._id,
            dosage: medicine.standardDosage || "As directed by the clinic",
            details: request.note ? `Patient request: ${request.note}` : "Patient-requested medication",
            quantity: request.quantity,
          }],
        });
        await medicationRequests().updateOne(
          { _id: request._id },
          { $set: { prescriptionId: prescription._id, updatedAt: new Date() } },
        );
      } catch (err) {
        await medicationRequests().updateOne(
          { _id: request._id },
          { $set: { status: "pending", updatedAt: new Date() }, $unset: { staffId: "", responseNote: "", reviewedAt: "" } },
        );
        throw err;
      }
    }

    const updated = await medicationRequests().findOne({ _id: request._id });
    const [currentMedicine, patient] = await Promise.all([
      medicine ? Promise.resolve(medicine) : medicines().findOne({ _id: request.medicineId }),
      users().findOne({ _id: request.patientId }, { projection: { firstName: 1, lastName: 1 } }),
    ]);
    res.json({ medicationRequest: shapeRequest(updated, currentMedicine, patient) });
  } catch (err) {
    next(err);
  }
});

export default router;
