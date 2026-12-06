import { Router } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { appointments, medicalRecords, messages, users } from "../db.js";
import { requireAuth, requireRole } from "../middleware.js";
import { httpError, isPast } from "../slots.js";

/* ********************************************************
       Appointment chat routes for patients and staff
   ******************************************************** */

const router = Router();

// All routes in this file require the user to be authenticated and either a patient or staff member.
router.use(requireAuth, requireRole("patient", "staff"));

async function loadChatAppointment(appointmentId, user) {
  if (!ObjectId.isValid(appointmentId)) throw httpError(404, "Conversation not found");
  const participantField = user.role === "patient" ? "patientId" : "staffId";
  const appointment = await appointments().findOne({
    _id: new ObjectId(appointmentId),
    [participantField]: user._id,
    status: { $in: ["approved", "completed"] },
  });
  if (!appointment) throw httpError(404, "Conversation not found");
  return appointment;
}

function isChatClosed(appointment) {
  return Boolean(appointment.chatClosedAt || appointment.chatClosedBy?.length);
}

async function canCloseChat(appointment) {
  if (isPast(appointment.date, appointment.time) || appointment.status === "completed") return true;
  return Boolean(await medicalRecords().findOne({ appointmentId: appointment._id }, { projection: { _id: 1 } }));
}

// GET /messages/conversations: list appointment chats available to the authenticated user.
router.get("/conversations", async (req, res, next) => {
  try {
    const participantField = req.user.role === "patient" ? "patientId" : "staffId";
    const rows = await appointments()
      .aggregate([
        { $match: { [participantField]: req.user._id, status: { $in: ["approved", "completed"] } } },
        { $sort: { date: -1, time: -1 } },
        { $lookup: { from: "users", localField: "patientId", foreignField: "_id", as: "patient" } },
        { $unwind: "$patient" },
        { $lookup: { from: "users", localField: "staffId", foreignField: "_id", as: "staff" } },
        { $unwind: "$staff" },
      ])
      .toArray();

    const conversations = await Promise.all(rows.map(async (appointment) => {
      const lastMessage = await messages()
        .findOne(
          { appointmentId: appointment._id, deletedBy: { $ne: req.user._id } },
          { sort: { sentDateTime: -1 } },
        );
      return {
        appointmentId: appointment._id.toString(),
        date: appointment.date,
        time: appointment.time,
        status: appointment.status,
        reason: appointment.reason,
        closed: isChatClosed(appointment),
        canClose: await canCloseChat(appointment),
        patient: {
          id: appointment.patient._id.toString(),
          firstName: appointment.patient.firstName,
          lastName: appointment.patient.lastName,
          phoneNumber: appointment.patient.phoneNumber,
        },
        staff: {
          id: appointment.staff._id.toString(),
          firstName: appointment.staff.firstName,
          lastName: appointment.staff.lastName,
          staffRole: appointment.staff.staffRole,
          phoneNumber: appointment.staff.phoneNumber,
        },
        lastMessage: lastMessage?.messageContent ?? null,
      };
    }));
    res.json({ conversations });
  } catch (err) {
    next(err);
  }
});

// ------------------------------------------------------------------
//  Direct chats: a patient messages any doctor or nurse, no appointment needed.
//  Direct messages are stored without an appointmentId.
// ------------------------------------------------------------------

const shapeMessage = (message) => ({
  id: message._id.toString(),
  appointmentId: message.appointmentId?.toString() ?? null,
  patientId: message.patientId.toString(),
  staffId: message.staffId.toString(),
  senderId: message.senderId.toString(),
  messageContent: message.messageContent,
  sentDateTime: message.sentDateTime,
  messageStatus: message.messageStatus,
});

const shapeContact = (user) => ({
  id: user._id.toString(),
  firstName: user.firstName,
  lastName: user.lastName,
  staffRole: user.staffRole,
  phoneNumber: user.phoneNumber,
});

function isClosedBy(message, user) {
  return Boolean(message?.closedBy?.some((userId) => userId.equals(user._id)));
}

// Patients can start a direct chat with any active doctor or nurse. Staff can only
// reply to a patient who has already messaged them directly.
async function loadDirectContact(counterpartId, user) {
  if (!ObjectId.isValid(counterpartId)) throw httpError(404, "Contact not found");
  const _id = new ObjectId(counterpartId);
  if (user.role === "patient") {
    const staff = await users().findOne({ _id, role: "staff", staffRole: { $in: ["doctor", "nurse"] }, isActive: { $ne: false } });
    if (!staff) throw httpError(404, "Staff member not found");
    return { contact: staff, patientId: user._id, staffId: staff._id };
  }
  const patient = await users().findOne({ _id, role: "patient", isActive: { $ne: false } });
  const started = patient && await messages().findOne(
    { patientId: patient._id, staffId: user._id, appointmentId: null },
    { projection: { _id: 1 } },
  );
  if (!started) throw httpError(404, "Conversation not found");
  return { contact: patient, patientId: patient._id, staffId: user._id };
}

// GET /messages/direct: the direct chats the authenticated user has with messages in them.
router.get("/direct", async (req, res, next) => {
  try {
    const isPatient = req.user.role === "patient";
    const ownField = isPatient ? "patientId" : "staffId";
    const otherField = isPatient ? "staffId" : "patientId";
    const rows = await messages().aggregate([
      { $match: { [ownField]: req.user._id, appointmentId: null, deletedBy: { $ne: req.user._id } } },
      { $sort: { sentDateTime: -1 } },
      {
        $group: {
          _id: "$" + otherField,
          lastMessage: { $first: "$messageContent" },
          lastSentAt: { $first: "$sentDateTime" },
          closedBy: { $first: "$closedBy" },
        },
      },
      { $sort: { lastSentAt: -1 } },
      { $lookup: { from: "users", localField: "_id", foreignField: "_id", as: "contact" } },
      { $unwind: "$contact" },
    ]).toArray();
    res.json({
      directChats: rows.map((row) => ({
        contact: shapeContact(row.contact),
        lastMessage: row.lastMessage,
        lastSentAt: row.lastSentAt,
        closed: row.closedBy?.some((userId) => userId.equals(req.user._id)) ?? false,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// GET /messages/direct/:contactId: the contact and the message thread with them.
router.get("/direct/:contactId", async (req, res, next) => {
  try {
    const { contact, patientId, staffId } = await loadDirectContact(req.params.contactId, req.user);
    const thread = await messages()
      .find({ patientId, staffId, appointmentId: null, deletedBy: { $ne: req.user._id } })
      .sort({ sentDateTime: 1 })
      .toArray();
    const lastMessage = thread[thread.length - 1];
    res.json({
      contact: { ...shapeContact(contact), closed: isClosedBy(lastMessage, req.user) },
      messages: thread.map(shapeMessage),
    });
  } catch (err) {
    next(err);
  }
});

// POST /messages/direct/:contactId/close: move this user's direct chat into history.
router.post("/direct/:contactId/close", async (req, res, next) => {
  try {
    const { patientId, staffId } = await loadDirectContact(req.params.contactId, req.user);
    const filter = { patientId, staffId, appointmentId: null };
    if (!(await messages().findOne(filter, { projection: { _id: 1 } }))) {
      throw httpError(404, "Conversation not found");
    }
    await messages().updateMany(filter, { $addToSet: { closedBy: req.user._id } });
    res.json({ closed: true });
  } catch (err) {
    next(err);
  }
});

// POST /messages/direct/:contactId/reopen: restore this user's direct chat to active chats.
router.post("/direct/:contactId/reopen", async (req, res, next) => {
  try {
    const { patientId, staffId } = await loadDirectContact(req.params.contactId, req.user);
    const filter = { patientId, staffId, appointmentId: null };
    if (!(await messages().findOne(filter, { projection: { _id: 1 } }))) {
      throw httpError(404, "Conversation not found");
    }
    await messages().updateMany(filter, { $pull: { closedBy: req.user._id } });
    res.json({ closed: false });
  } catch (err) {
    next(err);
  }
});

// POST /messages/direct/:contactId: send a text message in a direct chat.
router.post("/direct/:contactId", async (req, res, next) => {
  try {
    const { messageContent } = z.object({ messageContent: z.string().trim().min(1).max(5000) }).parse(req.body);
    const { patientId, staffId } = await loadDirectContact(req.params.contactId, req.user);
    const lastMessage = await messages().findOne(
      { patientId, staffId, appointmentId: null },
      { sort: { sentDateTime: -1 }, projection: { closedBy: 1 } },
    );
    if (isClosedBy(lastMessage, req.user)) {
      throw httpError(409, "Reopen this chat before sending a message");
    }
    const message = {
      patientId,
      staffId,
      senderId: req.user._id,
      messageContent,
      sentDateTime: new Date(),
      messageStatus: "unread",
      deletedBy: [],
      closedBy: [],
    };
    const { insertedId } = await messages().insertOne(message);
    res.status(201).json({ message: shapeMessage({ ...message, _id: insertedId }) });
  } catch (err) {
    next(err);
  }
});

// GET /messages: list messages for the authenticated user and optional appointment.
router.get("/", async (req, res, next) => {
  try {
    const filter = {
      [req.user.role === "patient" ? "patientId" : "staffId"]: req.user._id,
      deletedBy: { $ne: req.user._id },
    };
    if (typeof req.query.appointmentId === "string") {
      const appointment = await loadChatAppointment(req.query.appointmentId, req.user);
      filter.appointmentId = appointment._id;
    } else {
      const counterpart = req.user.role === "patient" ? req.query.staffId : req.query.patientId;
      if (typeof counterpart === "string") {
        if (!ObjectId.isValid(counterpart)) throw httpError(400, "Invalid conversation participant ID");
        filter[req.user.role === "patient" ? "staffId" : "patientId"] = new ObjectId(counterpart);
      }
    }
    const result = await messages().find(filter).sort({ sentDateTime: 1 }).toArray();
    res.json({
      messages: result.map((message) => ({
        id: message._id.toString(),
        appointmentId: message.appointmentId?.toString() ?? null,
        patientId: message.patientId.toString(),
        staffId: message.staffId.toString(),
        senderId: message.senderId.toString(),
        messageContent: message.messageContent,
        sentDateTime: message.sentDateTime,
        messageStatus: message.messageStatus,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// POST /messages: send a text message in an appointment conversation.
router.post("/", async (req, res, next) => {
  try {
    const body = z.object({
      appointmentId: z.string().refine(ObjectId.isValid),
      messageContent: z.string().trim().min(1).max(5000),
    }).parse(req.body);

    const appointment = await loadChatAppointment(body.appointmentId, req.user);
    if (isChatClosed(appointment)) {
      throw httpError(403, "This chat is closed and can no longer receive messages");
    }

    const message = {
      patientId: appointment.patientId,
      staffId: appointment.staffId,
      appointmentId: appointment._id,
      senderId: req.user._id,
      messageContent: body.messageContent,
      sentDateTime: new Date(),
      messageStatus: "unread",
      deletedBy: [],
    };
    const { insertedId } = await messages().insertOne(message);
    res.status(201).json({
      message: {
        id: insertedId.toString(),
        appointmentId: message.appointmentId?.toString() ?? null,
        patientId: message.patientId.toString(),
        staffId: message.staffId.toString(),
        senderId: message.senderId.toString(),
        messageContent: message.messageContent,
        sentDateTime: message.sentDateTime,
        messageStatus: message.messageStatus,
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /messages/conversations/:appointmentId/close: close the conversation for both participants.
router.post("/conversations/:appointmentId/close", async (req, res, next) => {
  try {
    const appointment = await loadChatAppointment(req.params.appointmentId, req.user);
    if (!isChatClosed(appointment) && !(await canCloseChat(appointment))) {
      throw httpError(400, "Chats can be closed after the appointment date or medical record completion");
    }
    await appointments().updateOne(
      { _id: appointment._id },
      {
        $set: { chatClosedAt: appointment.chatClosedAt ?? new Date() },
        $addToSet: { chatClosedBy: req.user._id },
      },
    );
    res.json({ closed: true });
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
