import "server-only";
import { extractText, getDocumentProxy } from "unpdf";

import { normalizeCvText } from "./cvPrepare";

export const CV_MAX_PAGES = 15;
export const CV_STORED_TEXT_MAX_CHARS = 20_000;
export const CV_MIN_TEXT_CHARS = 200;

export class CvTextError extends Error {
  constructor(readonly code: "unreadable" | "too_many_pages" | "no_text", message: string) {
    super(message);
    this.name = "CvTextError";
  }
}

/**
 * Extracts text from a validated PDF. No OCR: scanned PDFs throw `no_text`.
 * Callers should keep the application on `no_text` (HR can still read the CV) with ai_status = 'failed'
 * and reject only `unreadable` / `too_many_pages`. Never log the returned text.
 */
export async function extractCvText(buffer: Buffer): Promise<string> {
  let raw: string;
  try {
    // new Uint8Array(buffer) copies, so the original buffer stays intact for upload.
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    if (pdf.numPages > CV_MAX_PAGES) {
      throw new CvTextError("too_many_pages", "The CV has too many pages.");
    }
    const result = await extractText(pdf, { mergePages: true });
    raw = result.text;
  } catch (error) {
    if (error instanceof CvTextError) throw error;
    throw new CvTextError("unreadable", "The PDF could not be read.");
  }

  const clean = normalizeCvText(raw).slice(0, CV_STORED_TEXT_MAX_CHARS);
  if (clean.length < CV_MIN_TEXT_CHARS) {
    throw new CvTextError("no_text", "The PDF contains no readable text.");
  }
  return clean;
}