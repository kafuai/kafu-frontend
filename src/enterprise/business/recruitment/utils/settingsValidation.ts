import type { AiAnalysisMode, RecruitmentSettings } from "../types/recruitmentTypes";
import type { ValidationResult } from "./jobValidation";
import { validateWeights } from "./matchingScore";

export const AI_MODES: readonly AiAnalysisMode[] = ["manual", "auto_prescreened", "auto_all"];
export const LINKEDIN_MODES = ["hidden", "optional", "required"] as const;

/**
 * Owner-editable settings ONLY. The monthly AI limit is controlled by the platform admin
 * and is deliberately not accepted here.
 */
export function validateSettingsInput(body: unknown): ValidationResult<Partial<RecruitmentSettings>> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, errors: ["Invalid request body."] };
  }
  const b = body as Record<string, unknown>;
  const errors: string[] = [];
  const out: Partial<RecruitmentSettings> = {};

  if (b.defaultWeights !== undefined) {
    const w = validateWeights(b.defaultWeights);
    if (w) out.defaultWeights = w;
    else errors.push("Matching weights must be whole numbers that add up to 100.");
  }

  if (b.aiAnalysisMode !== undefined) {
    const mode = AI_MODES.find((m) => m === b.aiAnalysisMode);
    if (mode) out.aiAnalysisMode = mode;
    else errors.push("Invalid AI analysis mode.");
  }

  if (b.prescreenMinScore !== undefined) {
    const n = b.prescreenMinScore;
    if (typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 100) out.prescreenMinScore = n;
    else errors.push("The pre-screen threshold must be a whole number from 0 to 100.");
  }

  if (b.linkedinField !== undefined) {
    const mode = LINKEDIN_MODES.find((m) => m === b.linkedinField);
    if (mode) out.linkedinField = mode;
    else errors.push("Invalid LinkedIn field setting.");
  }

  if (errors.length) return { ok: false, errors };
  if (Object.keys(out).length === 0) return { ok: false, errors: ["Nothing to update."] };
  return { ok: true, value: out };
}