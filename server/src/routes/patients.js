import { Router } from "express";
import { z } from "zod";
import { users } from "../db.js";
import { requireAuth, requireRole } from "../middleware.js";

/* *********************************************************
    Patient lookup so staff can choose who to prescribe to
   ********************************************************* */

const router = Router();

// Only staff and administrators can look patients up.
router.use(requireAuth, requireRole("staff", "admin"));

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// GET /patients?q=: active patients (name and date of birth only), optionally filtered by name.
router.get("/", async (req, res, next) => {
  try {
    const { q } = z.object({ q: z.string().trim().max(50).optional() }).parse(req.query);
    const filter = { role: "patient", isActive: { $ne: false } };
    if (q) {
      const words = q.split(/\s+/).map(escapeRegex);
      filter.$and = words.map((word) => ({
        $or: [
          { firstName: { $regex: word, $options: "i" } },
          { lastName: { $regex: word, $options: "i" } },
        ],
      }));
    }
    const list = await users().find(filter)
      .project({ firstName: 1, lastName: 1, dateOfBirth: 1 })
      .sort({ lastName: 1, firstName: 1 })
      .limit(50)
      .toArray();
    res.json({
      patients: list.map((patient) => ({
        id: patient._id.toString(),
        firstName: patient.firstName,
        lastName: patient.lastName,
        dateOfBirth: patient.dateOfBirth.toISOString().slice(0, 10),
      })),
    });
  } catch (err) {
    next(err);
  }
});

export default router;
