import { Router } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { prescriptionDetails, prescriptions, refillRequests } from "../db.js";
import { requireAuth, requireRole } from "../middleware.js";
import {
  assertItemsAvailable,
  hydrate,
  insertPrescription,
  objectIdString,
} from "../prescription-helpers.js";
import { httpError } from "../slots.js";

/* ***************************************************************
    Refill request routes: patients ask, staff approve or deny
   *************************************************************** */

const router = Router();

// All routes in this file require the user to be authenticated.
router.use(requireAuth);

// Which refill requests a user can see: patients their own, staff the ones for prescriptions they wrote.
function scopeFor(user) {
  if (user.role === "patient") return { patientId: user._id };
  if (user.role === "staff") return { staffId: user._id };
  return {};
}

// Loads a refill request the user is allowed to see.
async function loadRequest(id, user) {
  if (!ObjectId.isValid(id)) throw httpError(404, "Refill request not found");
  const request = await refillRequests().findOne({ _id: new ObjectId(id), ...scopeFor(user) });
  if (!request) throw httpError(404, "Refill request not found");
  return request;
}

// Attaches the original prescription (with patient, prescriber and medicines) to each request.
async function shapeRequests(rows) {
  const originals = await hydrate(
    await prescriptions().find({ _id: { $in: rows.map((row) => row.prescriptionId) } }).toArray(),
  );
  const byId = new Map(originals.map((prescription) => [prescription.id, prescription]));
  return rows.map((row) => ({
    id: row._id.toString(),
    prescriptionId: row.prescriptionId.toString(),
    patientId: row.patientId.toString(),
    staffId: row.staffId.toString(),
    status: row.status,
    note: row.note,
    responseNote: row.responseNote ?? "",
    newPrescriptionId: row.newPrescriptionId?.toString() ?? null,
    createdAt: row.createdAt,
    resolvedAt: row.resolvedAt ?? null,
    prescription: byId.get(row.prescriptionId.toString()) ?? null,
  }));
}

// GET /refill-requests: list refill requests for the authenticated user (newest first).
router.get("/", async (req, res, next) => {
  try {
    const rows = await refillRequests().find(scopeFor(req.user)).sort({ createdAt: -1 }).toArray();
    res.json({ refillRequests: await shapeRequests(rows) });
  } catch (err) {
    next(err);
  }
});

// POST /refill-requests: a patient asks for a refill of a prescription they already picked up.
router.post("/", requireRole("patient"), async (req, res, next) => {
  try {
    const body = z.object({
      prescriptionId: objectIdString("Choose a valid prescription"),
      note: z.string().trim().max(300).default(""),
    }).parse(req.body);
    const prescription = await prescriptions().findOne({
      _id: new ObjectId(body.prescriptionId),
      patientId: req.user._id,
    });
    if (!prescription) throw httpError(404, "Prescription not found");
    if (prescription.pickupStatus !== "picked_up") {
      throw httpError(409, "Only prescriptions you have already picked up can be refilled");
    }
    if (await refillRequests().findOne({ prescriptionId: prescription._id, status: "pending" })) {
      throw httpError(409, "A refill request for this prescription is already waiting for review");
    }

    const now = new Date();
    const request = {
      prescriptionId: prescription._id,
      patientId: req.user._id,
      staffId: prescription.staffId,
      status: "pending",
      note: body.note,
      createdAt: now,
      updatedAt: now,
    };
    const { insertedId } = await refillRequests().insertOne(request);
    const [shaped] = await shapeRequests([{ ...request, _id: insertedId }]);
    res.status(201).json({ refillRequest: shaped });
  } catch (err) {
    next(err);
  }
});

// PATCH /refill-requests/:id: patients can cancel their pending request; staff and administrators approve or deny it.
router.patch("/:id", async (req, res, next) => {
  try {
    const body = z.object({
      status: z.enum(["approved", "denied", "cancelled"]),
      responseNote: z.string().trim().max(300).default(""),
    }).parse(req.body);
    const request = await loadRequest(req.params.id, req.user);

    if (req.user.role === "patient" && body.status !== "cancelled") {
      throw httpError(403, "You can only cancel your own refill request");
    }
    if (req.user.role !== "patient" && body.status === "cancelled") {
      throw httpError(403, "Only the patient can cancel a refill request");
    }
    if (request.status !== "pending") throw httpError(409, `A ${request.status} refill request cannot be changed`);

    // For approvals, make sure the medicines are still available before claiming the request.
    let items = [];
    if (body.status === "approved") {
      items = (await prescriptionDetails().find({ prescriptionId: request.prescriptionId }).toArray()).map((detail) => ({
        medicineId: detail.medicineId,
        dosage: detail.dosage,
        details: detail.details,
        quantity: detail.quantity ?? 1,
      }));
      if (items.length === 0) throw httpError(409, "The original prescription has no medicines to refill");
      await assertItemsAvailable(items);
    }

    const now = new Date();
    const claimed = await refillRequests().updateOne(
      { _id: request._id, status: "pending" },
      { $set: { status: body.status, responseNote: body.responseNote, resolvedAt: now, updatedAt: now } },
    );
    if (!claimed.matchedCount) throw httpError(409, "This refill request was just changed; refresh and try again");

    if (body.status === "approved") {
      try {
        // The refill is a new pending prescription, so it goes through approval, payment and pickup again.
        const created = await insertPrescription({
          patientId: request.patientId,
          staffId: request.staffId,
          items,
          refillOf: request.prescriptionId,
        });
        await refillRequests().updateOne({ _id: request._id }, { $set: { newPrescriptionId: created._id } });
      } catch (err) {
        await refillRequests().updateOne(
          { _id: request._id },
          { $set: { status: "pending", updatedAt: new Date() }, $unset: { resolvedAt: "", responseNote: "" } },
        );
        throw err;
      }
    }

    const [shaped] = await shapeRequests([await refillRequests().findOne({ _id: request._id })]);
    res.json({ refillRequest: shaped });
  } catch (err) {
    next(err);
  }
});

export default router;
