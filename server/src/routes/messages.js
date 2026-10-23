import { Router } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { messages, users } from "../db.js";
import { requireAuth, requireRole } from "../middleware.js";
import { httpError } from "../slots.js";

/* ********************************************************
          Messaging routes for patients and staff  
   ******************************************************** */

const router = Router();

// All routes in this file require the user to be authenticated and either a patient or staff member.
router.use(requireAuth, requireRole("patient", "staff"));

async function ensurePatientAndStaff(patientId, staffId) {
  const [patient, staff] = await Promise.all([
    users().findOne({ _id: patientId, role: "patient" }),
    users().findOne({ _id: staffId, role: "staff", isActive: { $ne: false } }),
  ]);
  if (!patient) throw httpError(404, "Patient not found");
  if (!staff) throw httpError(404, "Medical staff member not found");
}

// GET /messages: list messages for the authenticated user, optionally filtered by the other participant (staff or patient).
router.get("/", async (req, res, next) => {
  try {
    const filter = {
      [req.user.role === "patient" ? "patientId" : "staffId"]: req.user._id,
      deletedBy: { $ne: req.user._id },
    };
    const counterpart = req.user.role === "patient" ? req.query.staffId : req.query.patientId;
    if (typeof counterpart === "string") {
      if (!ObjectId.isValid(counterpart)) throw httpError(400, "Invalid conversation participant ID");
      filter[req.user.role === "patient" ? "staffId" : "patientId"] = new ObjectId(counterpart);
    }
    const result = await messages().find(filter).sort({ sentDateTime: 1 }).toArray();
    res.json({ messages: result });
  } catch (err) {
    next(err);
  }
});

// POST /messages: send a new message from the authenticated user to a patient or staff member, depending on the sender's role.
router.post("/", async (req, res, next) => {
  try {
    const body = z.object({
      patientId: z.string().refine(ObjectId.isValid).optional(),
      staffId: z.string().refine(ObjectId.isValid).optional(),
      messageContent: z.string().trim().min(1).max(5000),
    }).parse(req.body);

    let patientId;
    let staffId;
    if (req.user.role === "patient") {
      if (!body.staffId) throw httpError(400, "Choose a medical staff member");
      patientId = req.user._id;
      staffId = new ObjectId(body.staffId);
    } else if (req.user.role === "staff") {
      if (!body.patientId) throw httpError(400, "Choose a patient");
      patientId = new ObjectId(body.patientId);
      staffId = req.user._id;
    } else {
      throw httpError(403, "Administrators cannot send patient messages");
    }

    await ensurePatientAndStaff(patientId, staffId);
    const message = {
      patientId,
      staffId,
      senderId: req.user._id,
      messageContent: body.messageContent,
      sentDateTime: new Date(),
      messageStatus: "unread",
      deletedBy: [],
    };
    const { insertedId } = await messages().insertOne(message);
    res.status(201).json({ message: { ...message, id: insertedId.toString() } });
  } catch (err) {
    next(err);
  }
});

// PATCH /messages/:id/status: update the status of a message (e.g., mark as read) for the authenticated user.
router.patch("/:id/status", async (req, res, next) => {
  try {
    const { messageStatus } = z.object({ messageStatus: z.enum(["read"]) }).parse(req.body);
    if (!ObjectId.isValid(req.params.id)) throw httpError(404, "Message not found");
    const message = await messages().findOne({ _id: new ObjectId(req.params.id) });
    if (!message) throw httpError(404, "Message not found");
    const isRecipient = (req.user._id.equals(message.patientId) || req.user._id.equals(message.staffId)) &&
      !req.user._id.equals(message.senderId);
    if (!isRecipient) throw httpError(404, "Message not found");
    const updated = await messages().findOneAndUpdate(
      { _id: message._id },
      { $set: { messageStatus } },
      { returnDocument: "after" },
    );
    res.json({ message: updated });
  } catch (err) {
    next(err);
  }
});

// DELETE /messages/:id: mark a message as deleted for the authenticated user. The message is only fully deleted when both participants have marked it as deleted.
router.delete("/:id", async (req, res, next) => {
  try {
    if (!ObjectId.isValid(req.params.id)) throw httpError(404, "Message not found");
    const result = await messages().updateOne(
      {
        _id: new ObjectId(req.params.id),
        $or: [{ patientId: req.user._id }, { staffId: req.user._id }],
        deletedBy: { $ne: req.user._id },
      },
      { $addToSet: { deletedBy: req.user._id } },
    );
    if (!result.matchedCount) throw httpError(404, "Message not found");
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

export default router;
