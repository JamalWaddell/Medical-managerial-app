/* *******************************************
             Prescription Management Routes
   ******************************************* */

import { Router } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { medicines, payments, prescriptionDetails, prescriptions, users } from "../db.js";
import { requireAuth, requireRole } from "../middleware.js";
import {
  assertItemsAvailable,
  hydrate,
  hydrateOne,
  insertPrescription,
  itemSchema,
  objectIdString,
  rawItemsFor,
  shapeMedicine,
  takeStock,
  toItem,
} from "../prescription-helpers.js";
import { httpError } from "../slots.js";

const router = Router();

// All routes in this file require the user to be authenticated.
router.use(requireAuth, requireRole("patient", "staff"));

const STATUSES = ["pending", "approved", "picked_up", "cancelled"];

// Which pickup status each status may move to.
const allowedTransitions = {
  pending: ["approved", "cancelled"],
  approved: ["picked_up", "cancelled"],
  picked_up: [],
  cancelled: [],
};

// Helper function to determine the scope of prescriptions a user can access based on their role.
function scopeFor(user) {
  if (user.role === "patient") return { patientId: user._id };
  if (user.role === "staff") return { staffId: user._id };
  return {};
}

// Helper function to load a prescription by ID, ensuring the user has access to it.
async function loadPrescription(id, user) {
  if (!ObjectId.isValid(id)) throw httpError(404, "Prescription not found");
  const prescription = await prescriptions().findOne({ _id: new ObjectId(id), ...scopeFor(user) });
  if (!prescription) throw httpError(404, "Prescription not found");
  return prescription;
}

// Only the prescribing staff member (or an administrator) may change a prescription.
function assertCanManage(prescription, user, action) {
  if (user.role !== "admin" && !prescription.staffId.equals(user._id)) {
    throw httpError(403, `Only the prescribing staff member can ${action}`);
  }
}

// Only pending prescriptions can have their medicines edited.
function assertPending(prescription) {
  if (prescription.pickupStatus !== "pending") throw httpError(409, "Only pending prescriptions can be changed");
}

function parseDetailId(id) {
  if (!ObjectId.isValid(id)) throw httpError(404, "Prescription detail not found");
  return new ObjectId(id);
}

// Moves a prescription to a new pickup status, enforcing the rules for each step.
async function changePickupStatus(prescription, next) {
  if (!allowedTransitions[prescription.pickupStatus].includes(next)) {
    throw httpError(409, `A ${prescription.pickupStatus} prescription cannot become ${next}`);
  }
  const items = next === "cancelled" ? [] : await rawItemsFor(prescription._id);

  if (next === "approved") {
    if (items.length === 0) throw httpError(409, "Add at least one medicine before approving");
    await assertItemsAvailable(items.map((item) => ({
      medicineId: item.medicineId,
      quantity: item.quantity ?? 1,
    })));
  }
  if (next === "picked_up") {
    const paid = await payments().findOne({ prescriptionId: prescription._id, paymentStatus: "paid" });
    if (!paid) throw httpError(409, "Payment is required before pickup");
  }

  // Claim the status change first so two requests cannot both dispense the same prescription.
  const claimed = await prescriptions().updateOne(
    { _id: prescription._id, pickupStatus: prescription.pickupStatus },
    { $set: { pickupStatus: next, updatedAt: new Date() } },
  );
  if (!claimed.matchedCount) throw httpError(409, "Prescription status changed; refresh and try again");

  if (next === "picked_up") {
    try {
      await takeStock(items);
    } catch (err) {
      await prescriptions().updateOne({ _id: prescription._id }, { $set: { pickupStatus: prescription.pickupStatus } });
      throw err;
    }
  }
  return hydrateOne(await prescriptions().findOne({ _id: prescription._id }));
}

// GET /prescriptions: list prescriptions for the authenticated user, including their details.
// Staff and administrators can narrow the list with ?patientId= and ?status=.
router.get("/", async (req, res, next) => {
  try {
    const filter = scopeFor(req.user);
    if (typeof req.query.patientId === "string") {
      if (req.user.role === "patient") {
        if (req.query.patientId !== req.user._id.toString()) throw httpError(403, "You can only view your own prescriptions");
      } else {
        if (!ObjectId.isValid(req.query.patientId)) throw httpError(400, "Invalid patient ID");
        filter.patientId = new ObjectId(req.query.patientId);
      }
    }
    if (typeof req.query.status === "string") {
      if (!STATUSES.includes(req.query.status)) throw httpError(400, "Unknown prescription status");
      filter.pickupStatus = req.query.status;
    }
    const rows = await prescriptions().find(filter).sort({ prescriptionDate: -1 }).toArray();
    res.json({ prescriptions: await hydrate(rows) });
  } catch (err) {
    next(err);
  }
});

// POST /prescriptions: create a new prescription for a patient, optionally with its medicines. Only staff can create prescriptions.
router.post("/", requireRole("staff"), async (req, res, next) => {
  try {
    const body = z.object({
      patientId: objectIdString("Choose a valid patient"),
      details: z.array(itemSchema).max(20).default([]),
    }).parse(req.body);
    const patient = await users().findOne({ _id: new ObjectId(body.patientId), role: "patient" });
    if (!patient) throw httpError(404, "Patient not found");
    const items = body.details.map(toItem);
    await assertItemsAvailable(items);

    const prescription = await insertPrescription({ patientId: patient._id, staffId: req.user._id, items });
    res.status(201).json({ prescription: await hydrateOne(prescription) });
  } catch (err) {
    next(err);
  }
});

// Get /prescriptions/:id: retrieve a specific prescription by ID, including its details.
router.get("/:id", async (req, res, next) => {
  try {
    res.json({ prescription: await hydrateOne(await loadPrescription(req.params.id, req.user)) });
  } catch (err) {
    next(err);
  }
});

// Get /prescriptions/:id/details: retrieve the details of a specific prescription by ID.
router.get("/:id/details", async (req, res, next) => {
  try {
    const prescription = await hydrateOne(await loadPrescription(req.params.id, req.user));
    res.json({ prescriptionDetails: prescription.details });
  } catch (err) {
    next(err);
  }
});

// Adds a medicine detail to a pending prescription; only its prescriber or an administrator can edit it.
router.post("/:id/details", requireRole("staff", "admin"), async (req, res, next) => {
  try {
    const body = itemSchema.parse(req.body);
    const prescription = await loadPrescription(req.params.id, req.user);
    assertCanManage(prescription, req.user, "edit this prescription");
    assertPending(prescription);
    const medicine = await medicines().findOne({ _id: new ObjectId(body.medicineId) });
    if (!medicine) throw httpError(404, "Medicine not found");
    if (await prescriptionDetails().findOne({ prescriptionId: prescription._id, medicineId: medicine._id })) {
      throw httpError(409, `${medicine.medicineName} is already on this prescription`);
    }
    if (medicine.quantityInStock < body.quantity) {
      throw httpError(409, `${medicine.medicineName} does not have enough stock (${medicine.quantityInStock} left)`);
    }

    const detail = {
      prescriptionId: prescription._id,
      medicineId: medicine._id,
      dosage: body.dosage,
      details: body.details,
      quantity: body.quantity,
      createdAt: new Date(),
    };
    const { insertedId } = await prescriptionDetails().insertOne(detail);
    res.status(201).json({
      prescriptionDetail: {
        id: insertedId.toString(),
        medicineId: medicine._id.toString(),
        medicine: shapeMedicine(medicine),
        dosage: detail.dosage,
        details: detail.details,
        quantity: detail.quantity,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Updates a prescription detail; only its prescriber or an administrator can edit it.
router.patch("/:id/details/:detailId", requireRole("staff", "admin"), async (req, res, next) => {
  try {
    const body = z.object({
      dosage: z.string().trim().min(1).max(500).optional(),
      details: z.string().trim().max(500).optional(),
      quantity: z.number().int().min(1).max(99).optional(),
    }).refine((value) => Object.keys(value).length > 0, "Provide at least one field to update").parse(req.body);
    const prescription = await loadPrescription(req.params.id, req.user);
    assertCanManage(prescription, req.user, "edit this prescription");
    assertPending(prescription);
    if (body.quantity !== undefined) {
      const current = await prescriptionDetails().findOne({
        _id: parseDetailId(req.params.detailId),
        prescriptionId: prescription._id,
      });
      if (!current) throw httpError(404, "Prescription detail not found");
      const medicine = await medicines().findOne({ _id: current.medicineId });
      if (!medicine) throw httpError(404, "Medicine not found");
      if (body.quantity > medicine.quantityInStock) {
        throw httpError(409, `${medicine.medicineName} does not have enough stock (${medicine.quantityInStock} left)`);
      }
    }
    const detail = await prescriptionDetails().findOneAndUpdate(
      { _id: parseDetailId(req.params.detailId), prescriptionId: prescription._id },
      { $set: { ...body, updatedAt: new Date() } },
      { returnDocument: "after" },
    );
    if (!detail) throw httpError(404, "Prescription detail not found");
    const medicine = await medicines().findOne({ _id: detail.medicineId });
    res.json({
      prescriptionDetail: {
        id: detail._id.toString(),
        medicineId: detail.medicineId.toString(),
        medicine: shapeMedicine(medicine),
        dosage: detail.dosage,
        details: detail.details,
        quantity: detail.quantity ?? 1,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Removes a prescription detail; only its prescriber or an administrator can edit it.
router.delete("/:id/details/:detailId", requireRole("staff", "admin"), async (req, res, next) => {
  try {
    const prescription = await loadPrescription(req.params.id, req.user);
    assertCanManage(prescription, req.user, "edit this prescription");
    assertPending(prescription);
    const result = await prescriptionDetails().deleteOne({
      _id: parseDetailId(req.params.detailId),
      prescriptionId: prescription._id,
    });
    if (!result.deletedCount) throw httpError(404, "Prescription detail not found");
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// POST /prescriptions/:id/approve-pickup: approve the pickup of a prescription. Only the prescribing staff member or an administrator can approve pickups.
router.post("/:id/approve-pickup", requireRole("staff", "admin"), async (req, res, next) => {
  try {
    const prescription = await loadPrescription(req.params.id, req.user);
    assertCanManage(prescription, req.user, "approve this pickup");
    res.json({ prescription: await changePickupStatus(prescription, "approved") });
  } catch (err) {
    next(err);
  }
});

// PATCH /prescriptions/:id/pickup-status: approve, mark as picked up (takes stock), or cancel a prescription.
router.patch("/:id/pickup-status", requireRole("staff", "admin"), async (req, res, next) => {
  try {
    const { pickupStatus } = z.object({
      pickupStatus: z.enum(["approved", "picked_up", "cancelled"]),
    }).parse(req.body);
    const prescription = await loadPrescription(req.params.id, req.user);
    assertCanManage(prescription, req.user, "update pickup status");
    res.json({ prescription: await changePickupStatus(prescription, pickupStatus) });
  } catch (err) {
    next(err);
  }
});

export default router;
