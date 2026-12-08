import "server-only";
import { randomUUID } from "node:crypto";

import { createSupabaseAdminClient } from "@/lib/supabase-auth/admin";
import { sha256Buffer } from "./cvHash";

export const CV_BUCKET = "recruitment-cvs";
// 4 MB: Vercel rejects request bodies above 4.5 MB, so a larger CV could never reach the API.
export const CV_MAX_BYTES = 4 * 1024 * 1024;
const SIGNED_URL_TTL_SECONDS = 60;

export class CvValidationError extends Error {
  constructor(readonly code: "required" | "type" | "size" | "unsafe", message: string) {
    super(message);
    this.name = "CvValidationError";
  }
}

const MSG = {
  required: { en: "A CV file is required.", ar: "ملف السيرة الذاتية مطلوب." },
  type: { en: "Only PDF files are accepted.", ar: "يُقبل ملف PDF فقط." },
  size: { en: "The file is too large (max 5 MB).", ar: "حجم الملف كبير جدًا (الحد الأقصى 5 ميجابايت)." },
  unsafe: { en: "This file type is not allowed.", ar: "هذا الملف غير مسموح به." },
} as const;

// Active-content markers. Heuristic only (object streams can hide them) - this is NOT an antivirus.
const FORBIDDEN_PDF_MARKERS = ["/JavaScript", "/JS", "/Launch", "/EmbeddedFile", "/RichMedia"];

export interface ValidatedCv {
  buffer: Buffer;
  sha256: string;
  displayName: string; // metadata only, never part of the storage path
  sizeBytes: number;
}

export async function validateCvFile(file: unknown, lang: "ar" | "en"): Promise<ValidatedCv> {
  if (!(file instanceof File) || file.size === 0) {
    throw new CvValidationError("required", MSG.required[lang]);
  }
  if (file.size > CV_MAX_BYTES) throw new CvValidationError("size", MSG.size[lang]);
  if (file.type !== "application/pdf") throw new CvValidationError("type", MSG.type[lang]);

  const buffer = Buffer.from(await file.arrayBuffer());
  if (buffer.length > CV_MAX_BYTES) throw new CvValidationError("size", MSG.size[lang]);

  // Real signature, not the extension / declared MIME.
  if (buffer.subarray(0, 5).toString("latin1") !== "%PDF-") {
    throw new CvValidationError("type", MSG.type[lang]);
  }

  const raw = buffer.toString("latin1");
  if (FORBIDDEN_PDF_MARKERS.some((marker) => raw.includes(marker))) {
    throw new CvValidationError("unsafe", MSG.unsafe[lang]);
  }

  const displayName =
    file.name.replace(/[\\/\u0000-\u001f]/g, "").trim().slice(-100) || "cv.pdf";

  return { buffer, sha256: sha256Buffer(buffer), displayName, sizeBytes: buffer.length };
}

/** Path is fully server-generated: org / job / application / random. No user-controlled segment. */
export function buildCvPath(params: {
  organizationId: string;
  jobId: string;
  applicationId: string;
}): string {
  return [params.organizationId, params.jobId, params.applicationId, `${randomUUID()}.pdf`].join("/");
}

export async function uploadCv(path: string, buffer: Buffer): Promise<void> {
  const { error } = await createSupabaseAdminClient()
    .storage.from(CV_BUCKET)
    .upload(path, buffer, { contentType: "application/pdf", upsert: false });
  if (error) throw new Error("Unable to store the CV.");
}

export async function removeCv(path: string): Promise<void> {
  const { error } = await createSupabaseAdminClient().storage.from(CV_BUCKET).remove([path]);
  if (error) console.error("Orphan CV cleanup failed:", path);
}

/**
 * CALLER MUST have already verified: authenticated user, RECRUITMENT_CV_DOWNLOAD permission,
 * and that the application row belongs to the user's organization (path comes from that row).
 */
export async function createCvSignedUrl(path: string, downloadName: string): Promise<string> {
  const { data, error } = await createSupabaseAdminClient()
    .storage.from(CV_BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS, { download: downloadName });
  if (error || !data?.signedUrl) throw new Error("Unable to create CV link.");
  return data.signedUrl;
}