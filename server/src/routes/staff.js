import { Router } from "express";
import { ObjectId } from "mongodb";
import { appointments, users } from "../db.js";
import { requireAuth } from "../middleware.js";
import { daySlots, httpError, isPast, isValidDate } from "../slots.js";

/* *******************************************
     Returns staff members + availablity solts     
   ******************************************* */

const router = Router();
router.use(requireAuth);

// Practitioners a patient can book with (doctors and nurses).
router.get("/", async (_req, res, next) => {
  try {
    const staff = await users()
      .find({ role: "staff", staffRole: { $in: ["doctor", "nurse"] }, isActive: { $ne: false } })
      .project({ firstName: 1, lastName: 1, staffRole: 1 })
      .sort({ lastName: 1 })
      .toArray();
    res.json({
      staff: staff.map((s) => ({
        id: s._id.toString(),
        firstName: s.firstName,
        lastName: s.lastName,
        staffRole: s.staffRole,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// Free slots for a staff member on a date.
// `ignore` lets a reschedule treat the appointment's own slot as free.
router.get("/:id/availability", async (req, res, next) => {
  try {
    const { date, ignore } = req.query;
    if (typeof date !== "string" || !isValidDate(date)) throw httpError(400, "date must be YYYY-MM-DD");
    if (!ObjectId.isValid(req.params.id)) throw httpError(404, "Staff member not found");

    const filter = {
      staffId: new ObjectId(req.params.id),
      date,
      status: { $in: ["pending", "approved"] },
    };
    if (typeof ignore === "string" && ObjectId.isValid(ignore)) filter._id = { $ne: new ObjectId(ignore) };

    const taken = new Set((await appointments().find(filter).project({ time: 1 }).toArray()).map((a) => a.time));
    const slots = daySlots().filter((t) => !taken.has(t) && !isPast(date, t));
    res.json({ date, slots });
  } catch (err) {
    next(err);
  }
});

export default router;
