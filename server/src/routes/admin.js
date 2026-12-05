import bcrypt from "bcryptjs";
import { randomInt } from "node:crypto";
import { Router } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { appointments, medicationRequests, prescriptions, users } from "../db.js";
import { publicUser, requireAuth, requireRole } from "../middleware.js";
import { hydrate, roundMoney } from "../prescription-helpers.js";
import { assertBookable, httpError } from "../slots.js";

/* ********************************************************
     Admin-only routes for managing users and appointments       
   ******************************************************** */

const router = Router();
// All routes in this file require the user to be an active administrator.
router.use(requireAuth, requireRole("admin"));

// Email and staff role validation schemas for creating/updating users.
const emailSchema = z.string().trim().toLowerCase().email();
const staffRoleSchema = z.enum(["doctor", "nurse"]);
const managedRoleSchema = z.enum(["patient", "staff", "admin"]);
const temporaryPasswordCharacters = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

function parseDateOfBirth(value) {
  const date = new Date(`${value}T00:00:00Z`);
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value || date >= today) {
    throw httpError(400, "Date of birth must be a past date in YYYY-MM-DD format");
  }
  return date;
}

async function ensureAdminCanLoseAccess(current, nextRole, nextActive, actor) {
  if (
    current.role !== "admin" ||
    current.isActive === false ||
    (nextRole === "admin" && nextActive)
  ) return;
  if (current._id.equals(actor._id)) throw httpError(409, "You cannot remove your own administrator access");
  const activeAdmins = await users().countDocuments({ role: "admin", isActive: { $ne: false } });
  if (activeAdmins <= 1) throw httpError(409, "The last active administrator cannot be removed or deactivated");
}

// GET /admin/practitioner-applications: list practitioner accounts awaiting review.
router.get("/practitioner-applications", async (_req, res, next) => {
  try {
    const applications = await users().find({
      role: "pending_practitioner",
      applicationStatus: "pending",
    })
      .project({ passwordHash: 0 })
      .sort({ createdAt: 1 })
      .toArray();
    res.json({
      applications: applications.map((user) => ({
        ...publicUser(user),
        createdAt: user.createdAt,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /admin/practitioner-applications/:id: approve or deny a practitioner application.
router.patch("/practitioner-applications/:id", async (req, res, next) => {
  try {
    if (!ObjectId.isValid(req.params.id)) throw httpError(404, "Practitioner application not found");
    const { decision } = z.object({
      decision: z.enum(["approved", "denied"]),
    }).parse(req.body);
    const applicationId = new ObjectId(req.params.id);
    const current = await users().findOne({
      _id: applicationId,
      role: "pending_practitioner",
      applicationStatus: "pending",
    });
    if (!current) throw httpError(404, "Pending practitioner application not found");

    const set = {
      role: decision === "approved" ? "staff" : "pending_practitioner",
      applicationStatus: decision,
      updatedAt: new Date(),
    };
    if (decision === "approved") set.staffRole = current.requestedStaffRole;
    const update = { $set: set };
    if (decision === "approved") update.$unset = { requestedStaffRole: "" };
    const updated = await users().findOneAndUpdate(
      { _id: applicationId, role: "pending_practitioner", applicationStatus: "pending" },
      update,
      { returnDocument: "after", projection: { passwordHash: 0 } },
    );
    if (!updated) throw httpError(409, "This application was just reviewed; refresh and try again");
    res.json({ user: publicUser(updated) });
  } catch (err) {
    next(err);
  }
});

/// GET /admin/users: list all users (patients, staff, admins) without password hashes.
router.get("/users", async (_req, res, next) => {
  try {
    const list = await users().find({ role: { $in: ["patient", "staff", "admin"] } })
      .project({ passwordHash: 0 })
      .sort({ lastName: 1, firstName: 1 })
      .toArray();
    res.json({ users: list.map(publicUser) });
  } catch (err) {
    next(err);
  }
});

router.get("/password-reset-requests", async (_req, res, next) => {
  try {
    const requests = await users().find({
      role: { $in: ["patient", "staff", "admin"] },
      isActive: { $ne: false },
      passwordResetRequestStatus: { $in: ["requested", "issued"] },
    })
      .project({
        _id: 1,
        firstName: 1,
        lastName: 1,
        emailAddress: 1,
        passwordResetRequestStatus: 1,
        passwordResetRequestedAt: 1,
        passwordResetExpiresAt: 1,
      })
      .sort({ passwordResetRequestedAt: 1 })
      .toArray();

    res.json({
      requests: requests.map((user) => ({
        userId: user._id.toString(),
        firstName: user.firstName,
        lastName: user.lastName,
        emailAddress: user.emailAddress,
        status: user.passwordResetRequestStatus,
        requestedAt: user.passwordResetRequestedAt,
        expiresAt: user.passwordResetExpiresAt ?? null,
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.post("/password-reset-requests/:id/close", async (req, res, next) => {
  try {
    if (!ObjectId.isValid(req.params.id)) throw httpError(404, "Password reset request not found");
    const { requestedAt } = z.object({ requestedAt: z.string().datetime() }).parse(req.body);
    const result = await users().updateOne(
      {
        _id: new ObjectId(req.params.id),
        role: { $in: ["patient", "staff", "admin"] },
        passwordResetRequestStatus: { $in: ["requested", "issued"] },
        passwordResetRequestedAt: new Date(requestedAt),
      },
      {
        $set: { updatedAt: new Date() },
        $unset: {
          passwordResetRequestStatus: "",
          passwordResetRequestedAt: "",
          passwordResetTempHash: "",
          passwordResetExpiresAt: "",
        },
      },
    );
    if (!result.matchedCount) throw httpError(409, "This reset request changed. Refresh and try again.");
    res.json({ closed: true });
  } catch (err) {
    next(err);
  }
});

router.post("/password-reset-requests/:id/generate", async (req, res, next) => {
  try {
    if (!ObjectId.isValid(req.params.id)) throw httpError(404, "Password reset request not found");
    const userId = new ObjectId(req.params.id);
    const current = await users().findOne({
      _id: userId,
      role: { $in: ["patient", "staff", "admin"] },
      isActive: { $ne: false },
      passwordResetRequestStatus: { $in: ["requested", "issued"] },
    });
    if (!current) throw httpError(404, "Password reset request not found");

    const temporaryPassword = Array.from(
      { length: 8 },
      () => temporaryPasswordCharacters[randomInt(temporaryPasswordCharacters.length)],
    ).join("");
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 60 * 60 * 1000);
    const updated = await users().findOneAndUpdate(
      {
        _id: userId,
        isActive: { $ne: false },
        passwordResetRequestStatus: { $in: ["requested", "issued"] },
        passwordResetRequestedAt: current.passwordResetRequestedAt,
      },
      {
        $set: {
          passwordResetRequestStatus: "issued",
          passwordResetTempHash: await bcrypt.hash(temporaryPassword, 12),
          passwordResetExpiresAt: expiresAt,
          updatedAt: now,
        },
      },
      { returnDocument: "after", projection: { _id: 1 } },
    );
    if (!updated) throw httpError(409, "This reset request changed. Refresh and try again.");

    res.json({ temporaryPassword, expiresAt: expiresAt.toISOString() });
  } catch (err) {
    next(err);
  }
});

// POST /admin/users: create a patient, staff, or administrator account.
router.post("/users", async (req, res, next) => {
  try {
    const body = z.object({
      firstName: z.string().trim().min(1),
      lastName: z.string().trim().min(1),
      emailAddress: emailSchema,
      phoneNumber: z.string().trim().min(7),
      dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      gender: z.string().trim().max(80).optional(),
      address: z.string().trim().min(1, "Address is required").max(300),
      password: z.string().min(8),
      role: managedRoleSchema,
      staffRole: staffRoleSchema.optional(),
    }).superRefine((value, ctx) => {
      if (value.role === "staff" && !value.staffRole) {
        ctx.addIssue({ code: "custom", path: ["staffRole"], message: "Choose doctor or nurse for staff accounts" });
      }
      if (value.role !== "staff" && value.staffRole) {
        ctx.addIssue({ code: "custom", path: ["staffRole"], message: "Only staff accounts can have a staff role" });
      }
    }).parse(req.body);

    const now = new Date();
    const account = {
      firstName: body.firstName,
      lastName: body.lastName,
      emailAddress: body.emailAddress,
      phoneNumber: body.phoneNumber,
      ...(body.gender ? { gender: body.gender } : {}),
      address: body.address,
      passwordHash: await bcrypt.hash(body.password, 12),
      dateOfBirth: parseDateOfBirth(body.dateOfBirth),
      role: body.role,
      ...(body.role === "staff" ? { staffRole: body.staffRole } : {}),
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };

    try {
      const { insertedId } = await users().insertOne(account);
      res.status(201).json({ user: publicUser({ ...account, _id: insertedId }) });
    } catch (err) {
      if (err.code === 11000) throw httpError(409, "An account with that email already exists");
      throw err;
    }
  } catch (err) {
    next(err);
  }
});

// POST /admin/staff: create a new doctor or nurse account.
router.post("/staff", async (req, res, next) => {
  try {
    const body = z.object({
      firstName: z.string().trim().min(1),
      lastName: z.string().trim().min(1),
      emailAddress: emailSchema,
      phoneNumber: z.string().trim().min(7),
      address: z.string().trim().min(1, "Address is required").max(300),
      password: z.string().min(8),
      dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      staffRole: staffRoleSchema,
    }).parse(req.body);
    const dateOfBirth = new Date(`${body.dateOfBirth}T00:00:00Z`);
    if (Number.isNaN(dateOfBirth.getTime()) || dateOfBirth.toISOString().slice(0, 10) !== body.dateOfBirth ||
      dateOfBirth >= new Date()) {
      throw httpError(400, "Date of birth must be a past date in YYYY-MM-DD format");
    }

  // Create the staff member document
    const now = new Date();
    const staff = {
      firstName: body.firstName,
      lastName: body.lastName,
      emailAddress: body.emailAddress,
      phoneNumber: body.phoneNumber,
      address: body.address,
      passwordHash: await bcrypt.hash(body.password, 12),
      dateOfBirth,
      role: "staff",
      staffRole: body.staffRole,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };

    // Try statement to insert the new staff member into the database. If the email is already taken, MongoDB will throw a duplicate key error (code 11000).
    try {
      const { insertedId } = await users().insertOne(staff);
      res.status(201).json({
        staff: {
          id: insertedId.toString(),
          firstName: staff.firstName,
          lastName: staff.lastName,
          emailAddress: staff.emailAddress,
          phoneNumber: staff.phoneNumber,
          dateOfBirth: body.dateOfBirth,
          role: staff.role,
          staffRole: staff.staffRole,
          isActive: staff.isActive,
        },
      });
      //Catch errors from the insertOne operation.
    } catch (err) {
      if (err.code === 11000) throw httpError(409, "An account with that email already exists");
      throw err;
    }
  } catch (err) {
    next(err);
  }
});

// PATCH /admin/users/:id: update account details, role, password, or active status.
router.patch("/users/:id", async (req, res, next) => {
  try {
    if (!ObjectId.isValid(req.params.id)) throw httpError(404, "User not found");
    const body = z.object({
      firstName: z.string().trim().min(1).optional(),
      lastName: z.string().trim().min(1).optional(),
      emailAddress: emailSchema.optional(),
      phoneNumber: z.string().trim().min(7).optional(),
      dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      gender: z.string().trim().max(80).optional(),
      address: z.string().trim().max(300).optional(),
      password: z.string().min(8).optional(),
      role: managedRoleSchema.optional(),
      staffRole: staffRoleSchema.optional(),
      isActive: z.boolean().optional(),
    }).refine((value) => Object.keys(value).length > 0, "Provide at least one field to update").parse(req.body);
    const userId = new ObjectId(req.params.id);
    const current = await users().findOne({ _id: userId });
    if (!current) throw httpError(404, "User not found");
    const nextRole = body.role ?? current.role;
    if (nextRole === "staff" && !body.staffRole && !current.staffRole) {
      throw httpError(400, "A staff role is required for staff accounts");
    }
    if (nextRole !== "staff" && body.staffRole) throw httpError(400, "Only staff accounts can have a staff role");

    const nextActive = body.isActive ?? current.isActive !== false;
    await ensureAdminCanLoseAccess(current, nextRole, nextActive, req.user);

    const set = { updatedAt: new Date() };
    const unset = {};
    for (const field of ["firstName", "lastName", "emailAddress", "phoneNumber"]) {
      if (body[field] !== undefined) set[field] = body[field];
    }
    if (body.dateOfBirth !== undefined) set.dateOfBirth = parseDateOfBirth(body.dateOfBirth);
    if (body.gender !== undefined) {
      if (body.gender) set.gender = body.gender;
      else unset.gender = "";
    }
    if (body.address !== undefined) {
      if (body.address) set.address = body.address;
      else unset.address = "";
    }
    if (body.password !== undefined) set.passwordHash = await bcrypt.hash(body.password, 12);
    if (body.role) set.role = body.role;
    if (body.isActive !== undefined) set.isActive = body.isActive;
    if (body.password !== undefined || body.isActive === false) {
      for (const field of [
        "passwordResetRequestStatus",
        "passwordResetRequestedAt",
        "passwordResetTempHash",
        "passwordResetExpiresAt",
      ]) unset[field] = "";
    }
    if (nextRole === "staff" && (body.staffRole || current.staffRole)) {
      set.staffRole = body.staffRole ?? current.staffRole;
    }
    const update = { $set: set };
    if (nextRole !== "staff") unset.staffRole = "";
    if (Object.keys(unset).length) update.$unset = unset;
    try {
      const updated = await users().findOneAndUpdate(
        { _id: userId },
        update,
        { returnDocument: "after", projection: { passwordHash: 0 } },
      );
      if (!updated) throw httpError(404, "User not found");
      res.json({ user: publicUser(updated) });
    } catch (err) {
      if (err.code === 11000) throw httpError(409, "An account with that email already exists");
      throw err;
    }
  } catch (err) {
    next(err);
  }
});

// DELETE /admin/users/:id: deactivate sign-in while preserving linked records.
router.delete("/users/:id", async (req, res, next) => {
  try {
    if (!ObjectId.isValid(req.params.id)) throw httpError(404, "User not found");
    const userId = new ObjectId(req.params.id);
    const current = await users().findOne({ _id: userId });
    if (!current) throw httpError(404, "User not found");
    if (current.isActive !== false) {
      await ensureAdminCanLoseAccess(current, current.role, false, req.user);
    }
    const updated = await users().findOneAndUpdate(
      { _id: userId },
      {
        $set: { isActive: false, updatedAt: new Date() },
        $unset: {
          passwordResetRequestStatus: "",
          passwordResetRequestedAt: "",
          passwordResetTempHash: "",
          passwordResetExpiresAt: "",
        },
      },
      { returnDocument: "after", projection: { passwordHash: 0 } },
    );
    if (!updated) throw httpError(404, "User not found");
    res.json({ user: publicUser(updated) });
  } catch (err) {
    next(err);
  }
});

/* ********************************************************
     Payment hub: every bill in the clinic, with its payment
     and pickup status, for the administrator dashboard
   ******************************************************** */

const BILLING_STATUSES = ["unpaid", "pending_confirmation", "paid", "completed", "refunded", "cancelled"];

// Where a bill stands, combining its payment with its prescription's pickup status.
function billingStatusOf(bill) {
  const paymentStatus = bill.payment?.paymentStatus;
  if (paymentStatus === "paid") return bill.pickupStatus === "picked_up" ? "completed" : "paid";
  if (paymentStatus === "pending") return "pending_confirmation";
  if (paymentStatus === "refunded") return "refunded";
  if (bill.pickupStatus === "cancelled") return "cancelled";
  // No payment yet, or the last attempt failed.
  return "unpaid";
}

// GET /admin/payments: every prescription bill with its payment, pickup status, source and a summary.
router.get("/payments", async (_req, res, next) => {
  try {
    const rows = await prescriptions().find({}).sort({ updatedAt: -1, prescriptionDate: -1 }).toArray();
    const ids = rows.map((row) => row._id);
    const [hydrated, requests] = await Promise.all([
      hydrate(rows),
      ids.length
        ? medicationRequests().find({ prescriptionId: { $in: ids } }, { projection: { prescriptionId: 1 } }).toArray()
        : [],
    ]);
    const fromMedicationRequest = new Set(requests.map((request) => request.prescriptionId.toString()));

    const bills = hydrated.map((prescription) => {
      const billingStatus = billingStatusOf(prescription);
      return {
        ...prescription,
        billingStatus,
        source: prescription.refillOf ? "refill"
          : fromMedicationRequest.has(prescription.id) ? "medication_request" : "prescription",
        // A started or finished payment fixes the amount; otherwise the bill is the current total.
        amountDue: prescription.payment && prescription.payment.paymentStatus !== "failed"
          ? prescription.payment.amount
          : prescription.total,
        lastPaymentFailed: prescription.payment?.paymentStatus === "failed",
      };
    });

    const counts = Object.fromEntries(BILLING_STATUSES.map((status) => [status, 0]));
    let outstanding = 0;
    let collected = 0;
    for (const bill of bills) {
      counts[bill.billingStatus] += 1;
      if (bill.billingStatus === "unpaid" || bill.billingStatus === "pending_confirmation") outstanding += bill.amountDue;
      if (bill.billingStatus === "paid" || bill.billingStatus === "completed") collected += bill.amountDue;
    }

    res.json({
      bills,
      summary: {
        counts,
        outstanding: roundMoney(outstanding),
        collected: roundMoney(collected),
        awaitingPickup: counts.paid,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.patch("/appointments/:id/schedule", async (req, res, next) => {
  try {
    if (!ObjectId.isValid(req.params.id)) throw httpError(404, "Appointment not found");
    const body = z.object({
      staffId: z.string().refine(ObjectId.isValid).optional(),
      date: z.string(),
      time: z.string(),
    }).parse(req.body);
    assertBookable(body.date, body.time);
    const appointmentId = new ObjectId(req.params.id);
    const current = await appointments().findOne({ _id: appointmentId });
    if (!current) throw httpError(404, "Appointment not found");
    if (!["pending", "approved"].includes(current.status)) {
      throw httpError(409, `A ${current.status} appointment cannot be rescheduled`);
    }
    const staffId = body.staffId ? new ObjectId(body.staffId) : current.staffId;
    const staff = await users().findOne({
      _id: staffId,
      role: "staff",
      staffRole: { $in: ["doctor", "nurse"] },
      isActive: { $ne: false },
    });
    if (!staff) throw httpError(404, "That staff member is not available for appointments");

    const activeStatuses = { $in: ["pending", "approved"] };
    const [staffClash, patientClash] = await Promise.all([
      appointments().findOne({
        _id: { $ne: appointmentId },
        staffId,
        date: body.date,
        time: body.time,
        status: activeStatuses,
      }),
      appointments().findOne({
        _id: { $ne: appointmentId },
        patientId: current.patientId,
        date: body.date,
        time: body.time,
        status: activeStatuses,
      }),
    ]);
    if (staffClash) throw httpError(409, "That time is no longer available for this staff member");
    if (patientClash) throw httpError(409, "The patient already has an appointment at that time");

    const now = new Date();
    let result;
    try {
      result = await appointments().updateOne(
        { _id: appointmentId, status: activeStatuses, date: current.date, time: current.time },
        {
          $set: {
            staffId,
            date: body.date,
            time: body.time,
            status: "pending",
            updatedAt: now,
            statusUpdatedAt: now,
          },
          $unset: { reminderSentAt: "" },
          $push: {
            history: { date: current.date, time: current.time, changedBy: req.user._id, changedAt: now },
          },
        },
      );
    } catch (err) {
      if (err.code === 11000) throw httpError(409, "That time is no longer available for this staff member");
      throw err;
    }
    if (!result.matchedCount) throw httpError(409, "This appointment was just changed. Refresh and try again.");
    const updated = await appointments().findOne({ _id: appointmentId });
    res.json({ appointment: updated });
  } catch (err) {
    next(err);
  }
});

export default router;
