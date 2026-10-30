import { Router } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { medicines, prescriptionDetails } from "../db.js";
import { requireAuth } from "../middleware.js";
import { shapeMedicine } from "../prescription-helpers.js";
import { httpError } from "../slots.js";

/* ***********************************************
     Medicine inventory routes for administrators
   *********************************************** */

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

function requireInventoryRole(req, res, next) {
  if (req.user.role === "admin") return next();
  next(httpError(403, "Only administrators can manage medicine inventory"));
}

// Loads a medicine by ID, throwing a 404 error if the ID is invalid or the medicine does not exist.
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

router.patch("/:id", requireInventoryRole, async (req, res, next) => {
  try {
    if (!ObjectId.isValid(req.params.id)) throw httpError(404, "Medicine not found");
    const body = medicineSchema.partial().refine((value) => Object.keys(value).length > 0, "Provide at least one field to update").parse(req.body);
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

router.patch("/:id/stock", requireInventoryRole, async (req, res, next) => {
  try {
    if (!ObjectId.isValid(req.params.id)) throw httpError(404, "Medicine not found");
    const { quantityInStock } = z.object({
      quantityInStock: z.number().int().nonnegative(),
    }).parse(req.body);
    const medicine = await medicines().findOneAndUpdate(
      { _id: new ObjectId(req.params.id) },
      { $set: { quantityInStock, updatedAt: new Date() } },
      { returnDocument: "after" },
    );
    if (!medicine) throw httpError(404, "Medicine not found");
    res.json({ medicine: shapeMedicine(medicine) });
  } catch (err) {
    next(err);
  }
});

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
