import { Router } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { medicationRequests, medicines, users } from "../db.js";
import { requireAuth, requireRole } from "../middleware.js";
import {
  assertItemsAvailable,
  hydrateOne,
  insertPrescription,
  objectIdString,
  shapeMedicine,
} from "../prescription-helpers.js";
import { httpError } from "../slots.js";

/* ****************************************************************************
    Medication request routes: patients ask for a medicine that is not on a
    prescription, staff approve or deny. Approval creates a pending prescription.
   **************************************************************************** */

const router = Router();

// All routes in this file require the user to be authenticated.
router.use(requireAuth);

// Patients see their own requests; staff and administrators review every request.
const scopeFor = (user) => (user.role === "patient" ? { patientId: user._id } : {});

// Loads a request the user is allowed to see.
async function loadRequest(id, user) {
  if (!ObjectId.isValid(id)) throw httpError(404, "Medication request not found");
  const request = await medicationRequests().findOne({ _id: new ObjectId(id), ...scopeFor(user) });
  if (!request) throw httpError(404, "Medication request not found");
  return request;
}

// Attaches the medicine and patient to each request.
async function shapeRequests(rows) {
  if (rows.length === 0) return [];
  const [medicineRows, people] = await Promise.all([
    medicines().find({ _id: { $in: rows.map((row) => row.medicineId) } }).toArray(),
    users().find({ _id: { $in: rows.map((row) => row.patientId) } })
      .project({ firstName: 1, lastName: 1, dateOfBirth: 1 }).toArray(),
  ]);
  const medicineById = new Map(medicineRows.map((medicine) => [medicine._id.toString(), medicine]));
  const personById = new Map(people.map((person) => [person._id.toString(), person]));
  return rows.map((row) => {
    const patient = personById.get(row.patientId.toString());
    return {
      id: row._id.toString(),
      patientId: row.patientId.toString(),
      patient: patient && {
        id: patient._id.toString(),
        firstName: patient.firstName,
        lastName: patient.lastName,
        dateOfBirth: patient.dateOfBirth?.toISOString().slice(0, 10) ?? null,
      },
      medicineId: row.medicineId.toString(),
      medicine: shapeMedicine(medicineById.get(row.medicineId.toString())),
      quantity: row.quantity,
      note: row.note,
      status: row.status,
      responseNote: row.responseNote ?? "",
      newPrescriptionId: row.newPrescriptionId?.toString() ?? null,
      createdAt: row.createdAt,
      resolvedAt: row.resolvedAt ?? null,
    };
  });
}

// GET /medication-requests: list requests for the authenticated user (newest first).
router.get("/", async (req, res, next) => {
  try {
    const rows = await medicationRequests().find(scopeFor(req.user)).sort({ createdAt: -1 }).toArray();
    res.json({ medicationRequests: await shapeRequests(rows) });
  } catch (err) {
    next(err);
  }
});

// POST /medication-requests: a patient asks the clinic for a medicine that is not on a prescription.
router.post("/", requireRole("patient"), async (req, res, next) => {
  try {
    const body = z.object({
      medicineId: objectIdString("Choose a valid medicine"),
      quantity: z.number().int().min(1, "Quantity must be at least 1").max(99).default(1),
      note: z.string().trim().max(300).default(""),
    }).parse(req.body);
    const medicineId = new ObjectId(body.medicineId);

    const medicine = await medicines().findOne({ _id: medicineId });
    if (!medicine) throw httpError(404, "Medicine not found");
    if (medicine.quantityInStock < body.quantity) {
      throw httpError(409, medicine.quantityInStock > 0
        ? `${medicine.medicineName} only has ${medicine.quantityInStock} in stock`
        : `${medicine.medicineName} is out of stock`);
    }
    if (await medicationRequests().findOne({ patientId: req.user._id, medicineId, status: "pending" })) {
      throw httpError(409, `You already have a request for ${medicine.medicineName} waiting for review`);
    }

    const now = new Date();
    const request = {
      patientId: req.user._id,
      medicineId,
      quantity: body.quantity,
      note: body.note,
      status: "pending",
      createdAt: now,
      updatedAt: now,
    };
    const { insertedId } = await medicationRequests().insertOne(request);
    const [shaped] = await shapeRequests([{ ...request, _id: insertedId }]);
    res.status(201).json({ medicationRequest: shaped });
  } catch (err) {
    next(err);
  }
});

// PATCH /medication-requests/:id: patients cancel their pending request; staff and administrators approve or deny it.
router.patch("/:id", async (req, res, next) => {
  try {
    const body = z.object({
      status: z.enum(["approved", "denied", "cancelled"]),
      responseNote: z.string().trim().max(300).default(""),
    }).parse(req.body);
    const request = await loadRequest(req.params.id, req.user);

    if (req.user.role === "patient" && body.status !== "cancelled") {
      throw httpError(403, "You can only cancel your own request");
    }
    if (req.user.role !== "patient" && body.status === "cancelled") {
      throw httpError(403, "Only the patient can cancel a request");
    }
    if (request.status !== "pending") throw httpError(409, `A ${request.status} request cannot be changed`);

    // For approvals, make sure the medicine is still in stock before claiming the request.
    let item;
    if (body.status === "approved") {
      const medicine = await medicines().findOne({ _id: request.medicineId });
      if (!medicine) throw httpError(404, "Medicine not found");
      item = {
        medicineId: request.medicineId,
        dosage: medicine.standardDosage || "As directed by your doctor or nurse",
        details: request.note ? `Patient request: ${request.note}` : "Requested by the patient",
        quantity: request.quantity,
      };
      await assertItemsAvailable([item]);
    }

    const now = new Date();
    const claimed = await medicationRequests().updateOne(
      { _id: request._id, status: "pending" },
      {
        $set: {
          status: body.status,
          responseNote: body.responseNote,
          resolvedAt: now,
          updatedAt: now,
          ...(body.status === "cancelled" ? {} : { resolvedBy: req.user._id }),
        },
      },
    );
    if (!claimed.matchedCount) throw httpError(409, "This request was just changed; refresh and try again");

    if (body.status === "approved") {
      try {
        // The request becomes a new pending prescription written by the reviewer, so it goes through
        // pickup approval, payment and pickup like any other prescription.
        const created = await insertPrescription({
          patientId: request.patientId,
          staffId: req.user._id,
          items: [item],
        });
        await medicationRequests().updateOne({ _id: request._id }, { $set: { newPrescriptionId: created._id } });
      } catch (err) {
        await medicationRequests().updateOne(
          { _id: request._id },
          { $set: { status: "pending", updatedAt: new Date() }, $unset: { resolvedAt: "", responseNote: "", resolvedBy: "" } },
        );
        throw err;
      }
    }

    const [shaped] = await shapeRequests([await medicationRequests().findOne({ _id: request._id })]);
    res.json({ medicationRequest: shaped });
  } catch (err) {
    next(err);
  }
});

export default router;
