import jwt from "jsonwebtoken";
import { ObjectId } from "mongodb";
import { config } from "./config.js";
import { medicalDocumentsBucket } from "./db.js";
import { httpError } from "./slots.js";

/* ***********************************************************************
    Storage for patient medical documents, kept in the clinic's own
    MongoDB database (GridFS bucket "medicalDocuments"), never in a
    third-party media service.

    Files have no public URL. To open one, the API hands out a link with a
    signed token that only works for that one file and expires after a few
    minutes, so a browser can open it without the user's sign-in token.
   *********************************************************************** */

// How long a link to open a document stays valid.
const LINK_LIFETIME_SECONDS = 5 * 60;
// Marks these tokens so they can never be confused with sign-in tokens.
const LINK_AUDIENCE = "medical-document";

/** Stores a file and resolves to its id. */
export function storeMedicalDocument(buffer, { patientId, entryId, originalName, mimeType }) {
  return new Promise((resolve, reject) => {
    const stream = medicalDocumentsBucket().openUploadStream(originalName, {
      metadata: { patientId, entryId, mimeType },
    });
    stream.once("error", (err) => {
      console.error("Storing a medical document failed:", err?.message ?? err);
      reject(httpError(502, "The document couldn't be stored. Try again in a moment."));
    });
    stream.once("finish", () => resolve(stream.id));
    stream.end(buffer);
  });
}

/** Deletes stored files. Failures are logged, not thrown, so database cleanup still happens. */
export async function deleteMedicalDocuments(fileIds) {
  await Promise.all(fileIds.filter(Boolean).map(async (fileId) => {
    try {
      await medicalDocumentsBucket().delete(fileId);
    } catch (err) {
      console.error(`Deleting medical document ${fileId} failed:`, err?.message ?? err);
    }
  }));
}

/** A link path (relative to the API host) that opens one document for a few minutes. */
export function medicalDocumentLink(fileId) {
  const token = jwt.sign({ fid: fileId.toString() }, config.jwtSecret, {
    audience: LINK_AUDIENCE,
    expiresIn: LINK_LIFETIME_SECONDS,
  });
  return {
    path: `/api/medical-history/files/${token}`,
    expiresAt: new Date(Date.now() + LINK_LIFETIME_SECONDS * 1000).toISOString(),
  };
}

/** Express handler: streams the document a link token points to. */
export async function sendMedicalDocument(req, res, next) {
  try {
    let fileId;
    try {
      const payload = jwt.verify(req.params.token, config.jwtSecret, { audience: LINK_AUDIENCE });
      fileId = new ObjectId(payload.fid);
    } catch {
      throw httpError(403, "This link has expired. Go back and open the document again.");
    }

    const [file] = await medicalDocumentsBucket().find({ _id: fileId }).limit(1).toArray();
    if (!file) throw httpError(404, "Document not found");

    const safeName = file.filename.replace(/[^\w .()-]/g, "_");
    res.set({
      "Content-Type": file.metadata?.mimeType ?? "application/octet-stream",
      "Content-Length": String(file.length),
      "Content-Disposition": `inline; filename="${safeName}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    });
    medicalDocumentsBucket()
      .openDownloadStream(fileId)
      .once("error", (err) => {
        console.error(`Reading medical document ${fileId} failed:`, err?.message ?? err);
        if (!res.headersSent) next(httpError(500, "The document couldn't be read"));
        else res.destroy(err);
      })
      .pipe(res);
  } catch (err) {
    next(err);
  }
}
