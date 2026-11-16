/* *******************************************
       Medicine Catalogue and Inventory Routes
   ******************************************* */

import { Router } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { medicines, prescriptionDetails } from "../db.js";
import { requireAuth } from "../middleware.js";
import { shapeMedicine } from "../prescription-helpers.js";
import { httpError } from "../slots.js";

const router = Router();

// All routes in this file require the user to be authenticated.
router.use(requireAuth);

const medicineSchema = z.object({
  medicineName: z.string().trim().min(1),
  medicineType: z.string().trim().min(1),
  price: z.number().nonnegative(),
  medicineDescription: z.string().trim(),
  quantityInStock: z.number().int().nonnegative(),
  sideEffects: z.string().trim(),
  standardDosage: z.string().trim().default(""),
});

// Allows only staff and administrators to manage medicine inventory.
function requireInventoryRole(req, res, next) {
  if (req.user.role === "admin" || req.user.role === "staff") return next();
  next(httpError(403, "Only medical staff can manage medicine inventory"));
}

// Loads a medicine by ID or throws a not-found error.
async function loadMedicine(id) {
  if (!ObjectId.isValid(id)) throw httpError(404, "Medicine not found");
  const medicine = await medicines().findOne({ _id: new ObjectId(id) });
  if (!medicine) throw httpError(404, "Medicine not found");
  return medicine;
}

// GET /medicines: list every medicine, alphabetically.
router.get("/", async (_req, res, next) => {
  try {
    const list = await medicines().find({}).sort({ medicineName: 1 }).toArray();
    res.json({ medicines: list.map(shapeMedicine) });
  } catch (err) {
    next(err);
  }
});

// Reports whether a medicine is currently in stock.
router.get("/:id/availability", async (req, res, next) => {
  try {
    const medicine = await loadMedicine(req.params.id);
    res.json({ medicineId: medicine._id.toString(), available: medicine.quantityInStock > 0, quantityInStock: medicine.quantityInStock });
  } catch (err) {
    next(err);
  }
});

// GET /medicines/:id: one medicine with its description, side effects and standard dosage.
router.get("/:id", async (req, res, next) => {
  try {
    res.json({ medicine: shapeMedicine(await loadMedicine(req.params.id)) });
  } catch (err) {
    next(err);
  }
});

// Creates a medicine after validating its catalogue and stock fields.
router.post("/", requireInventoryRole, async (req, res, next) => {
  try {
    const body = medicineSchema.parse(req.body);
    const now = new Date();
    const medicine = { ...body, createdAt: now, updatedAt: now };
    const { insertedId } = await medicines().insertOne(medicine);
    res.status(201).json({ medicine: shapeMedicine({ ...medicine, _id: insertedId }) });
  } catch (err) {
    next(err);
  }
});

// Updates medicine details while limiting staff to stock changes.
router.patch("/:id", requireInventoryRole, async (req, res, next) => {
  try {
    if (!ObjectId.isValid(req.params.id)) throw httpError(404, "Medicine not found");
    const body = medicineSchema.partial().refine((value) => Object.keys(value).length > 0, "Provide at least one field to update").parse(req.body);
    if (req.user.role === "staff" && Object.keys(body).some((field) => field !== "quantityInStock")) {
      throw httpError(403, "Medical staff can only update medicine stock");
    }
    const medicine = await medicines().findOneAndUpdate(
      { _id: new ObjectId(req.params.id) },
      { $set: { ...body, updatedAt: new Date() } },
      { returnDocument: "after" },
    );
    if (!medicine) throw httpError(404, "Medicine not found");
    res.json({ medicine: shapeMedicine(medicine) });
  } catch (err) {
    next(err);
  }
});

// PATCH /medicines/:id/stock: staff and administrators change the stock on hand.
// Send { adjustBy: 5 } to add or { adjustBy: -3 } to remove, or { quantityInStock: 40 } to set an exact count.
const stockSchema = z.union([
  z.object({ adjustBy: z.number().int().min(-10000).max(10000).refine((n) => n !== 0, "Enter an amount to add or remove") }),
  z.object({ quantityInStock: z.number().int().nonnegative() }),
]);

router.patch("/:id/stock", requireInventoryRole, async (req, res, next) => {
  try {
    if (!ObjectId.isValid(req.params.id)) throw httpError(404, "Medicine not found");
    const body = stockSchema.parse(req.body);
    const _id = new ObjectId(req.params.id);
    const now = new Date();

    let medicine;
    if ("adjustBy" in body) {
      // Removing stock only matches when enough is on hand, so the count can never go below zero.
      const filter = body.adjustBy < 0 ? { _id, quantityInStock: { $gte: -body.adjustBy } } : { _id };
      medicine = await medicines().findOneAndUpdate(
        filter,
        { $inc: { quantityInStock: body.adjustBy }, $set: { updatedAt: now } },
        { returnDocument: "after" },
      );
      if (!medicine) {
        const current = await medicines().findOne({ _id });
        if (!current) throw httpError(404, "Medicine not found");
        throw httpError(409, `Only ${current.quantityInStock} of ${current.medicineName} in stock, so ${-body.adjustBy} cannot be removed`);
      }
    } else {
      medicine = await medicines().findOneAndUpdate(
        { _id },
        { $set: { quantityInStock: body.quantityInStock, updatedAt: now } },
        { returnDocument: "after" },
      );
      if (!medicine) throw httpError(404, "Medicine not found");
    }
    res.json({ medicine: shapeMedicine(medicine) });
  } catch (err) {
    next(err);
  }
});

// Deletes a medicine only when no prescription uses it.
router.delete("/:id", requireInventoryRole, async (req, res, next) => {
  try {
    if (!ObjectId.isValid(req.params.id)) throw httpError(404, "Medicine not found");
    const medicineId = new ObjectId(req.params.id);
    const medicine = await medicines().findOne({ _id: medicineId });
    if (!medicine) throw httpError(404, "Medicine not found");
    if (await prescriptionDetails().findOne({ medicineId })) {
      throw httpError(409, "Medicine is used by a prescription and cannot be removed");
    }
    await medicines().deleteOne({ _id: medicineId });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

export default router;
