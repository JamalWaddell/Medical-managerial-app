import { Router } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { medicines, prescriptionDetails } from "../db.js";
import { requireAuth, requireRole } from "../middleware.js";
import { shapeMedicine } from "../prescription-helpers.js";
import { httpError } from "../slots.js";

/* ***********************************************
     Medicine catalogue and inventory routes (staff adjust stock, administrators manage everything)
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

// PATCH /medicines/:id/stock: staff and administrators change the stock on hand.
// Send { adjustBy: 5 } to add or { adjustBy: -3 } to remove, or { quantityInStock: 40 } to set an exact count.
const stockSchema = z.union([
  z.object({ adjustBy: z.number().int().min(-10000).max(10000).refine((n) => n !== 0, "Enter an amount to add or remove") }),
  z.object({ quantityInStock: z.number().int().nonnegative() }),
]);

router.patch("/:id/stock", requireRole("staff", "admin"), async (req, res, next) => {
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
