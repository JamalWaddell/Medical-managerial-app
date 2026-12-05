import "dotenv/config";
import { v2 as cloudinary } from "cloudinary";
import { httpError } from "./slots.js";

/* ***********************************************************************
    Cloudinary storage for patient medical documents.

    Files are uploaded as "authenticated" assets: they have no public URL.
    The only way to open one is a short-lived signed download link that the
    API hands out after checking who is asking.

    Configure in server/.env with either
      CLOUDINARY_URL=cloudinary://<api_key>:<api_secret>@<cloud_name>
    or the three separate variables
      CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET
   *********************************************************************** */

const { CLOUDINARY_URL, CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;

// The SDK reads CLOUDINARY_URL by itself; the separate variables need an explicit config call.
if (!CLOUDINARY_URL && CLOUDINARY_CLOUD_NAME && CLOUDINARY_API_KEY && CLOUDINARY_API_SECRET) {
  cloudinary.config({
    cloud_name: CLOUDINARY_CLOUD_NAME,
    api_key: CLOUDINARY_API_KEY,
    api_secret: CLOUDINARY_API_SECRET,
  });
}
cloudinary.config({ secure: true });

export const cloudinaryConfigured = () => {
  const { cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret } = cloudinary.config();
  return Boolean(cloudName && apiKey && apiSecret);
};

function assertConfigured() {
  if (!cloudinaryConfigured()) {
    throw httpError(503, "Document uploads aren't set up on the server yet (Cloudinary is not configured)");
  }
}

// How long a link to open a document stays valid.
const LINK_LIFETIME_SECONDS = 5 * 60;

// Cloudinary treats images and PDFs alike as "image" resources, which keeps one code path for both.
const RESOURCE_TYPE = "image";
const DELIVERY_TYPE = "authenticated";

/** Uploads a file buffer privately under clinix/medical-history/<patientId>. */
export function uploadMedicalDocument(buffer, { patientId }) {
  assertConfigured();
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        resource_type: RESOURCE_TYPE,
        type: DELIVERY_TYPE,
        folder: `clinix/medical-history/${patientId}`,
        use_filename: false,
        unique_filename: true,
        overwrite: false,
      },
      (error, result) => {
        if (error || !result) {
          console.error("Cloudinary upload failed:", error?.message ?? error);
          reject(httpError(502, "The document couldn't be stored. Try again in a moment."));
        } else {
          resolve(result);
        }
      },
    );
    stream.end(buffer);
  });
}

/** A signed link to download one private document, valid for a few minutes. */
export function medicalDocumentLink(publicId, format) {
  assertConfigured();
  const expiresAt = Math.floor(Date.now() / 1000) + LINK_LIFETIME_SECONDS;
  return {
    url: cloudinary.utils.private_download_url(publicId, format, {
      resource_type: RESOURCE_TYPE,
      type: DELIVERY_TYPE,
      expires_at: expiresAt,
    }),
    expiresAt: new Date(expiresAt * 1000).toISOString(),
  };
}

/** Deletes stored documents. Failures are logged, not thrown, so database cleanup still happens. */
export async function deleteMedicalDocuments(publicIds) {
  if (!publicIds.length || !cloudinaryConfigured()) return;
  await Promise.all(publicIds.map(async (publicId) => {
    try {
      await cloudinary.uploader.destroy(publicId, { resource_type: RESOURCE_TYPE, type: DELIVERY_TYPE, invalidate: true });
    } catch (err) {
      console.error(`Cloudinary delete failed for ${publicId}:`, err?.message ?? err);
    }
  }));
}
