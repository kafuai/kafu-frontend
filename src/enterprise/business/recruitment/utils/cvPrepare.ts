/**
 * Prepares CV text for the AI: removes personal identifiers that are irrelevant to
 * competence (and cost tokens), then caps the length. Pure function - no server deps.
 */

export const CV_AI_TEXT_MAX_CHARS = 7000;
const HEAD_CHARS = 5000;
const TAIL_CHARS = 2000;

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function normalizeCvText(raw: string): string {
  return raw
    .replace(/\u0000/g, "")
    .replace(/[\u0001-\u0008\u000B\u000C\u000E-\u001F]/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function prepareCvForAI(text: string, candidateName: string): string {
  let out = text
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[email]")
    .replace(/(?:https?:\/\/|www\.)\S+|linkedin\.com\/\S+/gi, "[link]")
    .replace(/(?:\+|00)?\d[\d\s().-]{7,}\d/g, (m) =>
      (m.match(/\d/g) ?? []).length >= 9 ? "[phone]" : m,
    );

  const parts = [candidateName, ...candidateName.split(/\s+/)]
    .map((p) => p.trim())
    .filter((p, i) => p.length >= 4 || i === 0)
    .filter(Boolean);
  for (const part of parts) {
    out = out.replace(new RegExp(escapeRegExp(part), "gi"), "[candidate]");
  }

  out = normalizeCvText(out);
  if (out.length > CV_AI_TEXT_MAX_CHARS) {
    out = `${out.slice(0, HEAD_CHARS)}\n[...]\n${out.slice(-TAIL_CHARS)}`;
  }
  return out;
}