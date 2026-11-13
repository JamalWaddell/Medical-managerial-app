import { Router } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { appointments, users } from "../db.js";
import { requireAuth, requireRole } from "../middleware.js";
import { assertBookable, httpError } from "../slots.js";

/* ********************************************************
     Lists and manages appointments for patients and staff       
   ******************************************************** */

const router = Router();

// All routes in this file require the user to be authenticated.
router.use(requireAuth);

const ACTIVE = ["pending", "approved"];
const REMINDER_COOLDOWN_MS = 60 * 60 * 1000;

const slotSchema = z.object({
  date: z.string(),
  time: z.string(),
});

const bookSchema = slotSchema.extend({
  staffId: z.string().refine(ObjectId.isValid, "Choose a doctor or nurse"),
  reason: z.string().trim().min(3, "Tell us briefly why you're coming in").max(500),
});

// ---------- helpers ----------

function toDto(a) {
  return {
    id: a._id.toString(),
    date: a.date,
    time: a.time,
    status: a.status,
    statusUpdatedAt: a.statusUpdatedAt ?? a.updatedAt ?? a.createdAt,
    reason: a.reason,
    reminderSentAt: a.reminderSentAt ?? null,
    cancelReason: a.cancelReason ?? null,
    createdAt: a.createdAt,
    patient: {
      id: a.patient._id.toString(),
      firstName: a.patient.firstName,
      lastName: a.patient.lastName,
      phoneNumber: a.patient.phoneNumber,
      emailAddress: a.patient.emailAddress,
      dateOfBirth: a.patient.dateOfBirth,
      gender: a.patient.gender,
      address: a.patient.address,
    },
    staff: {
      id: a.staff._id.toString(),
      firstName: a.staff.firstName,
      lastName: a.staff.lastName,
      staffRole: a.staff.staffRole,
    },
  };
}

/** Appointments matching `match`, with patient and staff details attached. */
async function findDtos(match) {
  const rows = await appointments()
    .aggregate([
      { $match: match },
      { $sort: { date: 1, time: 1 } },
      { $lookup: { from: "users", localField: "patientId", foreignField: "_id", as: "patient" } },
      { $lookup: { from: "users", localField: "staffId", foreignField: "_id", as: "staff" } },
      { $unwind: "$patient" },
      { $unwind: "$staff" },
    ])
    .toArray();
  return rows.map(toDto);
}

/** What the signed-in user is allowed to see: patients their own, staff the ones assigned to them. */
function scopeFor(user) {
  if (user.role === "patient") return { patientId: user._id };
  if (user.role === "staff") return { staffId: user._id };
  return {}; // admin
}

/** Loads an appointment the user may access; unauthorised ids look like "not found". */
async function loadAccessible(req) {
  if (!ObjectId.isValid(req.params.id)) throw httpError(404, "Appointment not found");
  const found = await appointments().findOne({ _id: new ObjectId(req.params.id), ...scopeFor(req.user) });
  if (!found) throw httpError(404, "Appointment not found");
  return found;
}

const respondWith = async (res, id) => res.json({ appointment: (await findDtos({ _id: id }))[0] });

const slotTaken = () => httpError(409, "That time is no longer available. Please pick another slot.");

// ---------- routes ----------

router.get("/", async (req, res, next) => {
  try {
    const match = scopeFor(req.user);
    const { status } = req.query;
    if (typeof status === "string") match.status = status;
    res.json({ appointments: await findDtos(match) });
  } catch (err) {
    next(err);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const a = await loadAccessible(req);
    await respondWith(res, a._id);
  } catch (err) {
    next(err);
  }
});

// scheduleApnt()
router.post("/", requireRole("patient"), async (req, res, next) => {
  try {
    const { staffId, date, time, reason } = bookSchema.parse(req.body);
    assertBookable(date, time);

    const staff = await users().findOne({
      _id: new ObjectId(staffId),
      role: "staff",
      staffRole: { $in: ["doctor", "nurse"] },
      isActive: { $ne: false },
    });
    if (!staff) throw httpError(404, "That staff member isn't available for appointments");

    const clash = await appointments().findOne({
      patientId: req.user._id,
      date,
      time,
      status: { $in: ACTIVE },
    });
    if (clash) throw httpError(409, "You already have an appointment at that time");

    const now = new Date();
    const doc = {
      patientId: req.user._id,
      staffId: staff._id,
      date,
      time,
      status: "pending",
      reason,
      history: [],
      createdAt: now,
      updatedAt: now,
      statusUpdatedAt: now,
    };
    try {
      await appointments().insertOne(doc);
    } catch (err) {
      if (err.code === 11000) throw slotTaken();
      throw err;
    }
    res.status(201);
    await respondWith(res, doc._id);
  } catch (err) {
    next(err);
  }
});

// rescheduleApnt() (patient) / modifyApnt() (staff)
router.post("/:id/reschedule", requireRole("patient", "staff"), async (req, res, next) => {
  try {
    const { date, time } = slotSchema.parse(req.body);
    const current = await loadAccessible(req);
    if (!ACTIVE.includes(current.status)) throw httpError(409, `A ${current.status} appointment can't be rescheduled`);
    if (current.date === date && current.time === time) throw httpError(400, "Pick a different date or time");
    assertBookable(date, time);

    if (req.user.role === "patient") {
      const clash = await appointments().findOne({
        patientId: current.patientId,
        date,
        time,
        status: { $in: ACTIVE },
        _id: { $ne: current._id },
      });
      if (clash) throw httpError(409, "You already have an appointment at that time");
    }

    const now = new Date();
    let result;
    try {
      result = await appointments().updateOne(
        { _id: current._id, status: { $in: ACTIVE }, date: current.date, time: current.time },
        {
          $set: {
            date,
            time,
            // A patient's change needs the clinic to confirm it again; staff changes keep their status.
            status: req.user.role === "patient" ? "pending" : current.status,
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
      if (err.code === 11000) throw slotTaken();
      throw err;
    }
    if (result.matchedCount === 0) throw httpError(409, "This appointment was just changed. Refresh and try again.");

    await respondWith(res, current._id);
  } catch (err) {
    next(err);
  }
});

// cancelApnt()
router.post("/:id/cancel", requireRole("patient", "staff"), async (req, res, next) => {
  try {
    const { reason } = z.object({ reason: z.string().trim().min(3, "Please provide a cancellation reason").max(300) }).parse(req.body ?? {});
    const current = await loadAccessible(req);

    const now = new Date();
    const set = { status: "cancelled", cancelledBy: req.user._id, updatedAt: now, statusUpdatedAt: now };
    set.cancelReason = reason;

    const result = await appointments().updateOne({ _id: current._id, status: { $in: ACTIVE } }, { $set: set });
    if (result.matchedCount === 0) throw httpError(409, `This appointment is already ${current.status}`);

    await respondWith(res, current._id);
  } catch (err) {
    next(err);
  }
});

// approveApnt()
router.post("/:id/approve", requireRole("staff"), async (req, res, next) => {
  try {
    const current = await loadAccessible(req);
    const now = new Date();
    const result = await appointments().updateOne(
      { _id: current._id, status: "pending" },
      { $set: { status: "approved", updatedAt: now, statusUpdatedAt: now } },
    );
    if (result.matchedCount === 0) throw httpError(409, `Only pending appointments can be approved (this one is ${current.status})`);
    await respondWith(res, current._id);
  } catch (err) {
    next(err);
  }
});

// contactPatient(): flags a reminder for the patient to see.
// Push/SMS delivery isn't wired up yet; the patient app shows the reminder on the appointment.
router.post("/:id/remind", requireRole("staff"), async (req, res, next) => {
  try {
    const current = await loadAccessible(req);
    if (current.status !== "approved") throw httpError(409, "Only approved appointments can be reminded");
    if (current.reminderSentAt && Date.now() - current.reminderSentAt.getTime() < REMINDER_COOLDOWN_MS) {
      throw httpError(429, "A reminder was already sent in the last hour");
    }
    await appointments().updateOne(
      { _id: current._id, status: "approved" },
      { $set: { reminderSentAt: new Date(), updatedAt: new Date() } },
    );
    await respondWith(res, current._id);
  } catch (err) {
    next(err);
  }
});

// updateApntStatus()
router.post("/:id/status", requireRole("staff"), async (req, res, next) => {
  try {
    const { status } = z.object({ status: z.enum(["completed", "no_show"]) }).parse(req.body);
    const current = await loadAccessible(req);
    const now = new Date();
    const result = await appointments().updateOne(
      { _id: current._id, status: "approved" },
      { $set: { status, updatedAt: now, statusUpdatedAt: now } },
    );
    if (result.matchedCount === 0) throw httpError(409, "Only approved appointments can be marked completed or no-show");
    await respondWith(res, current._id);
  } catch (err) {
    next(err);
  }
});

export default router;
