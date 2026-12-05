import { Router } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { payments, prescriptions } from "../db.js";
import { requireAuth, requireRole } from "../middleware.js";
import { prescriptionTotal } from "../prescription-helpers.js";
import { httpError } from "../slots.js";

/* ********************************************************
         Payment routes for patients and administrators     
   ******************************************************** */

const router = Router();

// All routes in this file require the user to be authenticated.
router.use(requireAuth);

// Helper function to determine the scope of payments a user can access.
function scopeFor(user) {
  if (user.role === "admin") return null;
  return user.role === "patient" ? { patientId: user._id } : { staffId: user._id };
}

// Helper function to load a payment and its associated prescription, ensuring the user has access to it.
async function loadPayment(id, user) {
  if (!ObjectId.isValid(id)) throw httpError(404, "Payment not found");
  const payment = await payments().findOne({ _id: new ObjectId(id) });
  if (!payment) throw httpError(404, "Payment not found");
  const prescription = await prescriptions().findOne({ _id: payment.prescriptionId });
  if (!prescription) throw httpError(404, "Payment not found");
  const scope = scopeFor(user);
  if (scope && Object.keys(scope).some((key) => !prescription[key]?.equals(scope[key]))) {
    throw httpError(404, "Payment not found");
  }
  return { payment, prescription };
}

// Helper function to validate a payment before processing it.
function validatePayment(payment, prescription) {
  if (payment.paymentStatus !== "pending") throw httpError(409, "Only pending payments can be processed");
  if (!Number.isFinite(payment.amount) || payment.amount <= 0) throw httpError(400, "Payment amount is invalid");
  if (prescription.pickupStatus === "cancelled") throw httpError(409, "A cancelled prescription cannot be paid");
}

// GET /payments: list payments for the authenticated user, or all payments if the user is an administrator.
router.get("/", async (req, res, next) => {
  try {
    if (req.user.role === "admin") {
      return res.json({ payments: await payments().find({}).sort({ paymentDate: -1 }).toArray() });
    }
    const filter = scopeFor(req.user);
    const rows = await prescriptions().find(filter, { projection: { _id: 1 } }).toArray();
    const paymentList = rows.length
      ? await payments().find({ prescriptionId: { $in: rows.map((row) => row._id) } }).sort({ paymentDate: -1 }).toArray()
      : [];
    res.json({ payments: paymentList });
  } catch (err) {
    next(err);
  }
});

// POST /payments: create a payment for an approved prescription. Only patients can create payments.
// The amount is always the prescription total calculated on the server, never a value sent by the app.
router.post("/", requireRole("patient"), async (req, res, next) => {
  try {
    const body = z.object({
      prescriptionId: z.string().refine(ObjectId.isValid, "Choose a valid prescription"),
      paymentMethod: z.string().trim().min(1).max(50),
    }).parse(req.body);
    const prescription = await prescriptions().findOne({
      _id: new ObjectId(body.prescriptionId),
      patientId: req.user._id,
    });
    if (!prescription) throw httpError(404, "Prescription not found");
    if (prescription.pickupStatus === "cancelled") throw httpError(409, "A cancelled prescription cannot be paid");
    if (prescription.pickupStatus !== "approved") throw httpError(409, "A prescription can be paid once the clinic has approved it");

    const amount = await prescriptionTotal(prescription._id);
    if (amount <= 0) throw httpError(409, "There is nothing to pay for this prescription");
    if (await payments().findOne({ prescriptionId: prescription._id, paymentStatus: "paid" })) {
      throw httpError(409, "This prescription has already been paid");
    }
    // Reuse an unfinished payment instead of stacking up duplicates.
    const pending = await payments().findOne({ prescriptionId: prescription._id, paymentStatus: "pending" });
    if (pending) {
      await payments().updateOne({ _id: pending._id }, { $set: { amount, paymentMethod: body.paymentMethod, updatedAt: new Date() } });
      return res.json({ payment: { ...pending, amount, paymentMethod: body.paymentMethod, id: pending._id.toString() } });
    }

    const now = new Date();
    const payment = {
      prescriptionId: prescription._id,
      amount,
      paymentDate: now,
      paymentStatus: "pending",
      paymentMethod: body.paymentMethod,
      createdAt: now,
      updatedAt: now,
    };
    let insertedId;
    try {
      ({ insertedId } = await payments().insertOne(payment));
    } catch (err) {
      // The unique index allows only one open or paid payment per prescription.
      if (err.code === 11000) throw httpError(409, "A payment for this prescription is already in progress");
      throw err;
    }
    res.status(201).json({ payment: { ...payment, id: insertedId.toString() } });
  } catch (err) {
    next(err);
  }
});

// GET /payments/:id/receipt: retrieve a receipt for a payment if it has been successfully processed. Only the patient who made the payment or an administrator can access the receipt.
router.get("/:id/receipt", async (req, res, next) => {
  try {
    const { payment, prescription } = await loadPayment(req.params.id, req.user);
    if (payment.paymentStatus !== "paid") throw httpError(409, "A receipt is available after payment succeeds");
    res.json({
      receipt: {
        paymentId: payment._id.toString(),
        prescriptionId: prescription._id.toString(),
        amount: payment.amount,
        paymentDate: payment.paymentDate,
        paymentStatus: payment.paymentStatus,
        paymentMethod: payment.paymentMethod,
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /payments/:id/validate: validate a payment for a prescription. Only the patient who made the payment can validate it.
router.post("/:id/validate", requireRole("patient"), async (req, res, next) => {
  try {
    const { payment, prescription } = await loadPayment(req.params.id, req.user);
    validatePayment(payment, prescription);
    res.json({ valid: true, message: "Payment is valid for simulated processing" });
  } catch (err) {
    next(err);
  }
});

// POST /payments/:id/process: process a payment for a prescription. Only the patient who made the payment can process it.
router.post("/:id/process", requireRole("patient"), async (req, res, next) => {
  try {
    const { payment, prescription } = await loadPayment(req.params.id, req.user);
    validatePayment(payment, prescription);

    // This is a local simulation; it does not contact a payment provider.
    const result = await payments().updateOne(
      { _id: payment._id, paymentStatus: "pending" },
      { $set: { paymentStatus: "paid", paymentDate: new Date(), updatedAt: new Date() } },
    );
    if (!result.matchedCount) throw httpError(409, "This payment was already processed");
    res.json({ payment: { ...payment, paymentStatus: "paid" } });
  } catch (err) {
    next(err);
  }
});

// PATCH /payments/:id/status: confirm a pending payment (paid), mark it failed, or refund a paid one. Only administrators can update payment statuses.
router.patch("/:id/status", requireRole("admin"), async (req, res, next) => {
  try {
    const { payment, prescription } = await loadPayment(req.params.id, req.user);
    const { paymentStatus } = z.object({
      paymentStatus: z.enum(["paid", "failed", "refunded"]),
    }).parse(req.body);
    const allowed = payment.paymentStatus === "pending" && (paymentStatus === "paid" || paymentStatus === "failed") ||
      payment.paymentStatus === "paid" && paymentStatus === "refunded";
    if (!allowed) throw httpError(409, `A ${payment.paymentStatus} payment cannot become ${paymentStatus}`);
    if (paymentStatus === "paid") validatePayment(payment, prescription);
    const now = new Date();
    const result = await payments().updateOne(
      { _id: payment._id, paymentStatus: payment.paymentStatus },
      { $set: { paymentStatus, updatedAt: now, ...(paymentStatus === "paid" ? { paymentDate: now } : {}) } },
    );
    if (!result.matchedCount) throw httpError(409, "Payment status changed; refresh and try again");
    res.json({ payment: { ...payment, paymentStatus }, prescriptionId: prescription._id });
  } catch (err) {
    next(err);
  }
});

// GET /payments/:id: retrieve a payment by its ID. Only the patient who made the payment or an administrator can access the payment.
router.get("/:id", async (req, res, next) => {
  try {
    const { payment } = await loadPayment(req.params.id, req.user);
    res.json({ payment });
  } catch (err) {
    next(err);
  }
});

export default router;
