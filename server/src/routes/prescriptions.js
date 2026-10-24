import { Router } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { medicines, prescriptionDetails, prescriptions, users } from "../db.js";
import { requireAuth, requireRole } from "../middleware.js";
import { httpError } from "../slots.js";

/* **********************************************************
    Prescription and details routes for patients and staff    
   ********************************************************** */

const router = Router();

// All routes in this file require the user to be authenticated.
router.use(requireAuth);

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

// Helper function to retrieve prescription details along with associated medicine information for a given prescription ID.
async function detailsFor(prescriptionId) {
  return prescriptionDetails().aggregate([
    { $match: { prescriptionId } },
    { $lookup: { from: "medicines", localField: "medicineId", foreignField: "_id", as: "medicine" } },
    { $unwind: { path: "$medicine", preserveNullAndEmptyArrays: true } },
    { $sort: { createdAt: 1 } },
  ]).toArray();
}

// Helper function to retrieve prescription details for multiple prescriptions, grouped by prescription ID.
async function detailsForMany(prescriptionIds) {
  if (prescriptionIds.length === 0) return new Map();
  const rows = await prescriptionDetails().aggregate([
    { $match: { prescriptionId: { $in: prescriptionIds } } },
    { $lookup: { from: "medicines", localField: "medicineId", foreignField: "_id", as: "medicine" } },
    { $unwind: { path: "$medicine", preserveNullAndEmptyArrays: true } },
    { $sort: { createdAt: 1 } },
  ]).toArray();
  const grouped = new Map();
  for (const row of rows) {
    const key = row.prescriptionId.toString();
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(row);
  }
  return grouped;
}


// GET /prescriptions: list prescriptions for the authenticated user, including their details.
router.get("/", async (req, res, next) => {
  try {
    const rows = await prescriptions().find(scopeFor(req.user)).sort({ prescriptionDate: -1 }).toArray();
    const details = await detailsForMany(rows.map((prescription) => prescription._id));
    const list = rows.map((prescription) => ({
      ...prescription,
      details: details.get(prescription._id.toString()) ?? [],
    }));
    res.json({ prescriptions: list });
  } catch (err) {
    next(err);
  }
});

// POST /prescriptions: create a new prescription for a patient. Only staff can create prescriptions.
router.post("/", requireRole("staff"), async (req, res, next) => {
  try {
    const { patientId } = z.object({
      patientId: z.string().refine(ObjectId.isValid, "Choose a valid patient"),
    }).parse(req.body);
    const patient = await users().findOne({ _id: new ObjectId(patientId), role: "patient" });
    if (!patient) throw httpError(404, "Patient not found");
    const now = new Date();
    const prescription = {
      patientId: patient._id,
      staffId: req.user._id,
      prescriptionDate: now,
      pickupStatus: "pending",
      createdAt: now,
      updatedAt: now,
    };
    const { insertedId } = await prescriptions().insertOne(prescription);
    res.status(201).json({ prescription: { ...prescription, id: insertedId.toString(), details: [] } });
  } catch (err) {
    next(err);
  }
});

// Get /prescriptions/:id: retrieve a specific prescription by ID, including its details.
router.get("/:id", async (req, res, next) => {
  try {
    const prescription = await loadPrescription(req.params.id, req.user);
    res.json({
      prescription: {
        ...prescription,
        details: await detailsFor(prescription._id),
      },
    });
  } catch (err) {
    next(err);
  }
});

// Get /prescriptions/:id/details: retrieve the details of a specific prescription by ID.
router.get("/:id/details", async (req, res, next) => {
  try {
    const prescription = await loadPrescription(req.params.id, req.user);
    res.json({ prescriptionDetails: await detailsFor(prescription._id) });
  } catch (err) {
    next(err);
  }
});

// POST /prescriptions/:id/details: add a new detail (medicine and dosage) to a specific prescription. Only the prescribing staff member or an administrator can add details.
router.post("/:id/details", requireRole("staff", "admin"), async (req, res, next) => {
  try {
    const body = z.object({
      medicineId: z.string().refine(ObjectId.isValid, "Choose a valid medicine"),
      dosage: z.string().trim().min(1, "Dosage is required"),
      details: z.string().trim(),
    }).parse(req.body);
    const prescription = await loadPrescription(req.params.id, req.user);
    if (req.user.role !== "admin" && !prescription.staffId.equals(req.user._id)) {
      throw httpError(403, "Only the prescribing staff member can edit this prescription");
    }
    if (prescription.pickupStatus !== "pending") throw httpError(409, "Only pending prescriptions can be changed");
    const medicine = await medicines().findOne({ _id: new ObjectId(body.medicineId) });
    if (!medicine) throw httpError(404, "Medicine not found");

    const detail = {
      prescriptionId: prescription._id,
      medicineId: medicine._id,
      dosage: body.dosage,
      details: body.details,
      createdAt: new Date(),
    };
    const { insertedId } = await prescriptionDetails().insertOne(detail);
    res.status(201).json({ prescriptionDetail: { ...detail, id: insertedId.toString(), medicine } });
  } catch (err) {
    next(err);
  }
});

// PATCH /prescriptions/:id/details/:detailId: update a specific detail of a prescription. Only the prescribing staff member or an administrator can update details.
router.patch("/:id/details/:detailId", requireRole("staff", "admin"), async (req, res, next) => {
  try {
    const body = z.object({
      dosage: z.string().trim().min(1).optional(),
      details: z.string().trim().optional(),
    }).refine((value) => Object.keys(value).length > 0, "Provide at least one field to update").parse(req.body);
    const prescription = await loadPrescription(req.params.id, req.user);
    if (req.user.role !== "admin" && !prescription.staffId.equals(req.user._id)) {
      throw httpError(403, "Only the prescribing staff member can edit this prescription");
    }
    if (prescription.pickupStatus !== "pending") throw httpError(409, "Only pending prescriptions can be changed");
    if (!ObjectId.isValid(req.params.detailId)) throw httpError(404, "Prescription detail not found");
    const detail = await prescriptionDetails().findOneAndUpdate(
      { _id: new ObjectId(req.params.detailId), prescriptionId: prescription._id },
      { $set: { ...body, updatedAt: new Date() } },
      { returnDocument: "after" },
    );
    if (!detail) throw httpError(404, "Prescription detail not found");
    res.json({ prescriptionDetail: detail });
  } catch (err) {
    next(err);
  }
});

// DELETE /prescriptions/:id/details/:detailId: delete a specific detail from a prescription. Only the prescribing staff member or an administrator can delete details.
router.delete("/:id/details/:detailId", requireRole("staff", "admin"), async (req, res, next) => {
  try {
    const prescription = await loadPrescription(req.params.id, req.user);
    if (req.user.role !== "admin" && !prescription.staffId.equals(req.user._id)) {
      throw httpError(403, "Only the prescribing staff member can edit this prescription");
    }
    if (prescription.pickupStatus !== "pending") throw httpError(409, "Only pending prescriptions can be changed");
    if (!ObjectId.isValid(req.params.detailId)) throw httpError(404, "Prescription detail not found");
    const result = await prescriptionDetails().deleteOne({
      _id: new ObjectId(req.params.detailId),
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
    if (req.user.role !== "admin" && !prescription.staffId.equals(req.user._id)) {
      throw httpError(403, "Only the prescribing staff member can approve this pickup");
    }
    const result = await prescriptions().updateOne(
      { _id: prescription._id, pickupStatus: "pending" },
      { $set: { pickupStatus: "approved", updatedAt: new Date() } },
    );
    if (!result.matchedCount) throw httpError(409, "Only pending prescriptions can be approved");
    res.json({ prescription: { ...prescription, pickupStatus: "approved" } });
  } catch (err) {
    next(err);
  }
});

// POST /prescriptions/:id/cancel-pickup: cancel the pickup of a prescription. Only the prescribing staff member or an administrator can cancel pickups.
router.patch("/:id/pickup-status", requireRole("staff", "admin"), async (req, res, next) => {
  try {
    const { pickupStatus } = z.object({
      pickupStatus: z.enum(["approved", "picked_up", "cancelled"]),
    }).parse(req.body);
    const prescription = await loadPrescription(req.params.id, req.user);
    if (req.user.role !== "admin" && !prescription.staffId.equals(req.user._id)) {
      throw httpError(403, "Only the prescribing staff member can update pickup status");
    }
    const allowed = {
      pending: ["approved", "cancelled"],
      approved: ["picked_up", "cancelled"],
      picked_up: [],
      cancelled: [],
    };
    if (!allowed[prescription.pickupStatus].includes(pickupStatus)) {
      throw httpError(409, `A ${prescription.pickupStatus} prescription cannot become ${pickupStatus}`);
    }
    const result = await prescriptions().updateOne(
      { _id: prescription._id, pickupStatus: prescription.pickupStatus },
      { $set: { pickupStatus, updatedAt: new Date() } },
    );
    if (!result.matchedCount) throw httpError(409, "Prescription status changed; refresh and try again");
    res.json({ prescription: { ...prescription, pickupStatus } });
  } catch (err) {
    next(err);
  }
});

export default router;
