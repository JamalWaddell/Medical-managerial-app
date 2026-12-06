import multer from "multer";
import { httpError } from "./slots.js";

/* ***********************************************************************
    Shared handling for single-file uploads (multipart field "file").

    The type a phone declares for a file is unreliable (often
    application/octet-stream), so the real format is decided from the
    file's first bytes instead. A renamed file can't pass as a PDF or image.
   *********************************************************************** */

export const MIME_BY_FORMAT = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
};

/** Works out a file's format from its contents, or null if it isn't one we accept. */
export function detectFormat(buffer) {
  const ascii = (start, end) => buffer.subarray(start, end).toString("latin1");
  if (ascii(0, 5) === "%PDF-") return "pdf";
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "jpg";
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  if (ascii(4, 8) === "ftyp" && ["heic", "heix", "hevc", "heif", "mif1", "msf1"].includes(ascii(8, 12))) return "heic";
  return null;
}

const describeLimit = (bytes) => `${Math.round(bytes / (1024 * 1024))} MB`;

/**
 * Reads one uploaded file into memory and checks its size and format.
 * Resolves to { buffer, size, format, originalName }.
 */
export async function receiveFile(req, res, { maxBytes, formats, formatMessage }) {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes, files: 1, fields: 5 },
  }).single("file");

  await new Promise((resolve, reject) => {
    upload(req, res, (err) => {
      if (err instanceof multer.MulterError) {
        reject(httpError(
          err.code === "LIMIT_FILE_SIZE" ? 413 : 400,
          err.code === "LIMIT_FILE_SIZE" ? `Files must be ${describeLimit(maxBytes)} or smaller` : "Upload one file at a time",
        ));
      } else if (err) {
        reject(err);
      } else {
        resolve();
      }
    });
  });

  if (!req.file) throw httpError(400, "Choose a file to upload");
  if (!req.file.size) throw httpError(400, "That file is empty");
  const format = detectFormat(req.file.buffer);
  if (!format || !formats.includes(format)) throw httpError(415, formatMessage);

  const originalName = String(req.body?.originalName || req.file.originalname || `file.${format}`)
    .replace(/[\r\n\t"\\]/g, " ")
    .trim()
    .slice(0, 120);
  return { buffer: req.file.buffer, size: req.file.size, format, originalName };
}
