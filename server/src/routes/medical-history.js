import { Router } from "express";
import rateLimit from "express-rate-limit";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { medicalHistory, users } from "../db.js";
import { deleteMedicalDocuments, medicalDocumentLink, sendMedicalDocument, storeMedicalDocument } from "../medical-documents.js";
import { requireAuth, requireRole } from "../middleware.js";
import { httpError } from "../slots.js";
import { MIME_BY_FORMAT, receiveFile } from "../uploads.js";

/* ***********************************************************************
    Patient-written medical history: past and current conditions, with
    supporting documents stored privately in the clinic's own database.

    Patients manage their own history. Doctors, nurses and administrators
    can read any active patient's history (the same rule as medical records).
   *********************************************************************** */

const router = Router();

// GET /medical-history/files/:token: opens one document. The signed, short-lived token in the link
// is the permission (it is only handed out after the checks below), so a browser can open it directly.
router.get("/files/:token", sendMedicalDocument);

router.use(requireAuth, requireRole("patient", "staff", "admin"));

// Upload rules. The app (src/lib/medical-history.ts) checks the same limits before sending.
const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
const MAX_DOCUMENTS_PER_ENTRY = 5;
const MAX_ENTRIES_PER_PATIENT = 50;

// Uploads are slower and costlier than other requests, so cap them per client.
const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many uploads, try again in a few minutes" },
});

const STATUSES = ["current", "past"];

const entrySchema = z.object({
  condition: z.string().trim().min(1, "Describe the condition").max(120, "Keep the condition under 120 characters"),
  status: z.enum(STATUSES),
  since: z.string().trim().max(60, "Keep the date under 60 characters").default(""),
  details: z.string().trim().max(2000, "Keep the details under 2000 characters").default(""),
});

const shapeDocument = (doc) => ({
  id: doc._id.toString(),
  originalName: doc.originalName,
  format: doc.format,
  bytes: doc.bytes,
  uploadedAt: doc.uploadedAt,
});

const shapeEntry = (entry) => ({
  id: entry._id.toString(),
  patientId: entry.patientId.toString(),
  condition: entry.condition,
  status: entry.status,
  since: entry.since ?? "",
  details: entry.details ?? "",
  documents: (entry.documents ?? []).map(shapeDocument),
  createdAt: entry.createdAt,
  updatedAt: entry.updatedAt ?? entry.createdAt,
});

const parseId = (id, message) => {
  if (!/^[0-9a-fA-F]{24}$/.test(id)) throw httpError(404, message);
  return new ObjectId(id);
};

// Loads an entry the user may read. Patients only ever see their own.
async function loadEntry(id, user) {
  const filter = { _id: parseId(id, "Medical history entry not found") };
  if (user.role === "patient") filter.patientId = user._id;
  const entry = await medicalHistory().findOne(filter);
  if (!entry) throw httpError(404, "Medical history entry not found");
  return entry;
}

// Only the patient can change their own history.
async function loadOwnEntry(id, user) {
  if (user.role !== "patient") throw httpError(403, "Only the patient can change their medical history");
  return loadEntry(id, user);
}

// GET /medical-history?patientId=: a patient's history. Patients get their own; staff and admins name the patient.
router.get("/", async (req, res, next) => {
  try {
    let patientId = req.user._id;
    if (req.user.role !== "patient") {
      if (typeof req.query.patientId !== "string") throw httpError(400, "Choose a patient");
      patientId = parseId(req.query.patientId, "Patient not found");
    } else if (typeof req.query.patientId === "string" && req.query.patientId !== req.user._id.toString()) {
      throw httpError(403, "You can only view your own medical history");
    }

    const patient = await users().findOne(
      { _id: patientId, role: "patient" },
      { projection: { firstName: 1, lastName: 1, dateOfBirth: 1, gender: 1 } },
    );
    if (!patient) throw httpError(404, "Patient not found");

    const entries = await medicalHistory().find({ patientId }).sort({ status: 1, updatedAt: -1 }).toArray();
    res.json({
      patient: {
        id: patient._id.toString(),
        firstName: patient.firstName,
        lastName: patient.lastName,
        dateOfBirth: patient.dateOfBirth?.toISOString().slice(0, 10) ?? null,
        gender: patient.gender ?? null,
      },
      entries: entries.map(shapeEntry),
    });
  } catch (err) {
    next(err);
  }
});

// POST /medical-history: a patient adds a past or current condition.
router.post("/", requireRole("patient"), async (req, res, next) => {
  try {
    const body = entrySchema.parse(req.body);
    if (await medicalHistory().countDocuments({ patientId: req.user._id }) >= MAX_ENTRIES_PER_PATIENT) {
      throw httpError(409, `You can keep up to ${MAX_ENTRIES_PER_PATIENT} conditions in your history`);
    }
    const now = new Date();
    const entry = { patientId: req.user._id, ...body, documents: [], createdAt: now, updatedAt: now };
    const { insertedId } = await medicalHistory().insertOne(entry);
    res.status(201).json({ entry: shapeEntry({ ...entry, _id: insertedId }) });
  } catch (err) {
    next(err);
  }
});

// PATCH /medical-history/:id: a patient edits one of their conditions.
router.patch("/:id", async (req, res, next) => {
  try {
    const entry = await loadOwnEntry(req.params.id, req.user);
    const body = entrySchema.partial().refine((value) => Object.keys(value).length > 0, "Nothing to update").parse(req.body);
    const updated = await medicalHistory().findOneAndUpdate(
      { _id: entry._id },
      { $set: { ...body, updatedAt: new Date() } },
      { returnDocument: "after" },
    );
    if (!updated) throw httpError(404, "Medical history entry not found");
    res.json({ entry: shapeEntry(updated) });
  } catch (err) {
    next(err);
  }
});

// DELETE /medical-history/:id: a patient removes a condition and its documents.
router.delete("/:id", async (req, res, next) => {
  try {
    const entry = await loadOwnEntry(req.params.id, req.user);
    await medicalHistory().deleteOne({ _id: entry._id });
    await deleteMedicalDocuments((entry.documents ?? []).map((doc) => doc.fileId));
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// POST /medical-history/:id/documents: a patient attaches a supporting document (multipart field "file").
router.post("/:id/documents", uploadLimiter, async (req, res, next) => {
  try {
    const entry = await loadOwnEntry(req.params.id, req.user);
    if ((entry.documents ?? []).length >= MAX_DOCUMENTS_PER_ENTRY) {
      throw httpError(409, `Each condition can have up to ${MAX_DOCUMENTS_PER_ENTRY} documents`);
    }

    const file = await receiveFile(req, res, {
      maxBytes: MAX_DOCUMENT_BYTES,
      formats: Object.keys(MIME_BY_FORMAT),
      formatMessage: "That file isn't a valid PDF, JPEG, PNG, WebP or HEIC",
    });
    const mimeType = MIME_BY_FORMAT[file.format];
    const fileId = await storeMedicalDocument(file.buffer, {
      patientId: req.user._id,
      entryId: entry._id,
      originalName: file.originalName,
      mimeType,
    });
    const document = {
      _id: new ObjectId(),
      fileId,
      format: file.format,
      bytes: file.size,
      originalName: file.originalName,
      mimeType,
      uploadedAt: new Date(),
    };

    // Re-check the limit atomically, in case two uploads raced.
    const updated = await medicalHistory().findOneAndUpdate(
      { _id: entry._id, [`documents.${MAX_DOCUMENTS_PER_ENTRY - 1}`]: { $exists: false } },
      { $push: { documents: document }, $set: { updatedAt: new Date() } },
      { returnDocument: "after" },
    );
    if (!updated) {
      await deleteMedicalDocuments([document.fileId]);
      throw httpError(409, `Each condition can have up to ${MAX_DOCUMENTS_PER_ENTRY} documents`);
    }
    res.status(201).json({ entry: shapeEntry(updated) });
  } catch (err) {
    next(err);
  }
});

// GET /medical-history/:id/documents/:docId/link: a short-lived link to open a document.
router.get("/:id/documents/:docId/link", async (req, res, next) => {
  try {
    const entry = await loadEntry(req.params.id, req.user);
    const docId = parseId(req.params.docId, "Document not found");
    const document = (entry.documents ?? []).find((doc) => doc._id.equals(docId));
    if (!document) throw httpError(404, "Document not found");
    res.json(medicalDocumentLink(document.fileId));
  } catch (err) {
    next(err);
  }
});

// DELETE /medical-history/:id/documents/:docId: a patient removes a document.
router.delete("/:id/documents/:docId", async (req, res, next) => {
  try {
    const entry = await loadOwnEntry(req.params.id, req.user);
    const docId = parseId(req.params.docId, "Document not found");
    const document = (entry.documents ?? []).find((doc) => doc._id.equals(docId));
    if (!document) throw httpError(404, "Document not found");
    const updated = await medicalHistory().findOneAndUpdate(
      { _id: entry._id },
      { $pull: { documents: { _id: docId } }, $set: { updatedAt: new Date() } },
      { returnDocument: "after" },
    );
    await deleteMedicalDocuments([document.fileId]);
    res.json({ entry: shapeEntry(updated) });
  } catch (err) {
    next(err);
  }
});

export default router;
