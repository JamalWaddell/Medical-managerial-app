import * as DocumentPicker from 'expo-document-picker';
import { fetch as expoFetch } from 'expo/fetch';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import { api, type MedicalHistoryEntry } from '@/lib/api';

/* ***********************************************************************
    Picking, checking and uploading medical history documents.
    The server enforces the same rules (server/src/routes/medical-history.js).
   *********************************************************************** */

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
export const MAX_DOCUMENTS_PER_ENTRY = 5;
export const ACCEPTED_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
];
const ACCEPTED_EXTENSIONS = ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'];

/** Shown next to the upload buttons so patients know the rules up front. */
export const UPLOAD_RULES = 'PDF, JPEG, PNG, WebP or HEIC · up to 10 MB each · 5 per condition';

export type PickedFile = {
  uri: string;
  name: string;
  size: number | null;
  mimeType: string | null;
  /** On web the picker hands back a browser File that is uploaded as-is. */
  webFile?: Blob;
};

export const formatBytes = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

const extensionOf = (name: string) => name.split('.').pop()?.toLowerCase() ?? '';

/** Returns a reason the file can't be uploaded, or null when it is fine. */
export function checkFile(file: PickedFile): string | null {
  const typeOk = file.mimeType
    ? ACCEPTED_MIME_TYPES.includes(file.mimeType.toLowerCase())
    : ACCEPTED_EXTENSIONS.includes(extensionOf(file.name));
  if (!typeOk) return 'Only PDF, JPEG, PNG, WebP or HEIC files can be uploaded.';
  if (file.size !== null && file.size > MAX_DOCUMENT_BYTES) {
    return `That file is ${formatBytes(file.size)}. Files must be 10 MB or smaller.`;
  }
  if (file.size === 0) return 'That file is empty.';
  return null;
}

/** Opens the system file picker for a PDF or image. Returns null if the user cancels. */
export async function pickDocument(): Promise<PickedFile | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ACCEPTED_MIME_TYPES,
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  return {
    uri: asset.uri,
    name: asset.name,
    size: asset.size ?? null,
    mimeType: asset.mimeType ?? null,
    webFile: asset.file,
  };
}

function fromImageAsset(asset: ImagePicker.ImagePickerAsset): PickedFile {
  const mimeType = asset.mimeType ?? null;
  const fallbackExt = mimeType === 'image/png' ? 'png' : 'jpg';
  return {
    uri: asset.uri,
    name: asset.fileName || `photo-${Date.now()}.${fallbackExt}`,
    size: asset.fileSize ?? null,
    mimeType,
    webFile: asset.file,
  };
}

/** Picks a photo of a document from the photo library. */
export async function pickPhoto(): Promise<PickedFile | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
  if (result.canceled || !result.assets?.length) return null;
  return fromImageAsset(result.assets[0]);
}

/** Takes a photo of a paper document with the camera. Throws if camera access is refused. */
export async function takePhoto(): Promise<PickedFile | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) throw new Error('Camera access is needed to photograph a document. You can allow it in Settings.');
  const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 });
  if (result.canceled || !result.assets?.length) return null;
  return fromImageAsset(result.assets[0]);
}

/** Checks the file again (its real size on disk) and uploads it to a history entry. */
export async function uploadPickedFile(entryId: string, file: PickedFile): Promise<MedicalHistoryEntry> {
  const form = new FormData();
  form.append('originalName', file.name);

  if (Platform.OS === 'web') {
    if (!file.webFile) throw new Error("This file couldn't be read. Try choosing it again.");
    const problem = checkFile({ ...file, size: file.webFile.size });
    if (problem) throw new Error(problem);
    form.append('file', file.webFile as Blob, file.name);
    return (await api.uploadMedicalDocument(entryId, form)).entry;
  }

  const onDisk = new File(file.uri);
  const problem = checkFile({ ...file, size: onDisk.size ?? file.size });
  if (problem) throw new Error(problem);
  // expo-file-system's File is a Blob, so it can go straight into FormData with expo/fetch.
  form.append('file', onDisk as unknown as Blob);
  return (await api.uploadMedicalDocument(entryId, form, expoFetch as unknown as typeof fetch)).entry;
}
