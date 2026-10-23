import bcrypt from "bcryptjs";
import { Router } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { appointments, users } from "../db.js";
import { requireAuth, requireRole } from "../middleware.js";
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

/// GET /admin/users: list all users (patients, staff, admins) without password hashes.
router.get("/users", async (_req, res, next) => {
  try {
    const list = await users().find({})
      .project({ passwordHash: 0 })
      .sort({ lastName: 1, firstName: 1 })
      .toArray();
    res.json({ users: list });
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

// PATCH /admin/users/:id: update a user's role, staff role, or active status.
router.patch("/users/:id", async (req, res, next) => {
  try {
    if (!ObjectId.isValid(req.params.id)) throw httpError(404, "User not found");
    const body = z.object({
      role: z.enum(["patient", "staff", "admin"]).optional(),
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

    const losesAdminAccess = current.role === "admin" &&
      (nextRole !== "admin" || body.isActive === false);
    if (losesAdminAccess) {
      if (current._id.equals(req.user._id)) throw httpError(409, "You cannot remove your own administrator access");
      const activeAdmins = await users().countDocuments({ role: "admin", isActive: { $ne: false } });
      if (activeAdmins <= 1) throw httpError(409, "The last active administrator cannot be removed or deactivated");
    }

    const set = { updatedAt: new Date() };
    if (body.role) set.role = body.role;
    if (body.isActive !== undefined) set.isActive = body.isActive;
    if (nextRole === "staff" && (body.staffRole || current.staffRole)) {
      set.staffRole = body.staffRole ?? current.staffRole;
    }
    const update = { $set: set };
    if (nextRole !== "staff") update.$unset = { staffRole: "" };
    const updated = await users().findOneAndUpdate(
      { _id: userId },
      update,
      { returnDocument: "after", projection: { passwordHash: 0 } },
    );
    res.json({ user: updated });
  } catch (err) {
    next(err);
  }
});

// DELETE /admin/users/:id: delete a user and all their appointments.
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
          $set: { staffId, date: body.date, time: body.time, status: "pending", updatedAt: now },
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
