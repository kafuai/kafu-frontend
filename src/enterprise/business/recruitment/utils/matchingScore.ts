import { createHash } from "node:crypto";

import type {
  AiAnalysisMode,
  CriterionScores,
  MatchWeights,
} from "../types/recruitmentTypes";

export const PROMPT_VERSION = "recruit-match-v1";

export const sha256 = (value: string): string =>
  createHash("sha256").update(value).digest("hex");

/* ------------------------------ weights ------------------------------ */

export function validateWeights(value: unknown): MatchWeights | null {
  if (typeof value !== "object" || value === null) return null;
  const w = value as Record<string, unknown>;
  const keys = ["skills", "experience", "education", "requirements"] as const;
  const out = {} as MatchWeights;
  for (const key of keys) {
    const n = w[key];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > 100) return null;
    out[key] = n;
  }
  const total = out.skills + out.experience + out.education + out.requirements;
  return total === 100 ? out : null;
}

/** The ONLY place the final score is computed. AI never supplies it. */
export function computeOverallScore(
  scores: CriterionScores,
  weights: MatchWeights,
): number {
  const total =
    scores.skills * weights.skills +
    scores.experience * weights.experience +
    scores.education * weights.education +
    scores.requirements * weights.requirements;
  return Math.round((total / 100) * 10) / 10;
}

/* --------------------------- local pre-screen --------------------------- */

export function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[^\p{L}\p{N}+#\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export type Script = "arabic" | "latin" | "mixed" | "none";

export function detectScript(text: string): Script {
  const arabic = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  if (arabic + latin === 0) return "none";
  const ratio = arabic / (arabic + latin);
  if (ratio > 0.7) return "arabic";
  if (ratio < 0.3) return "latin";
  return "mixed";
}

export interface PrescreenResult {
  /** 0-100, or null when the pre-screen is not meaningful. */
  score: number | null;
  matched: string[];
  /** true => pre-screen must NOT gate the AI analysis. */
  bypass: boolean;
}

/**
 * Free, deterministic keyword coverage of the job's skills in the CV text.
 * It only decides whether to spend AI budget automatically. It never rejects anyone
 * and is never shown as the candidate's match score.
 */
export function prescreenSkills(jobSkills: readonly string[], cvText: string): PrescreenResult {
  const skills = jobSkills.map((s) => s.trim()).filter(Boolean);
  if (skills.length === 0) return { score: null, matched: [], bypass: true };

  // Keyword matching across different scripts is unreliable (Arabic CV vs English skills).
  const skillScript = detectScript(skills.join(" "));
  const cvScript = detectScript(cvText);
  const crossScript =
    cvScript === "mixed" || skillScript === "mixed"
      ? false
      : skillScript !== "none" && cvScript !== "none" && skillScript !== cvScript;
  if (crossScript) return { score: null, matched: [], bypass: true };

  const haystack = ` ${normalizeForMatch(cvText)} `;
  const matched = skills.filter((skill) => {
    const needle = normalizeForMatch(skill);
    return needle.length > 0 && haystack.includes(` ${needle} `);
  });

  return {
    score: Math.round((matched.length / skills.length) * 100),
    matched,
    bypass: false,
  };
}

export function shouldAutoAnalyze(
  mode: AiAnalysisMode,
  prescreen: PrescreenResult,
  minScore: number,
): boolean {
  if (mode === "manual") return false;
  if (mode === "auto_all") return true;
  return prescreen.bypass || (prescreen.score ?? 0) >= minScore;
}

/* ------------------------------- caching ------------------------------- */

export interface JobCriteriaForHash {
  title: string;
  description: string;
  responsibilities: string;
  requirements: string;
  qualifications: string;
  skills: readonly string[];
}

export const buildJobHash = (job: JobCriteriaForHash): string =>
  sha256(
    JSON.stringify([
      job.title,
      job.description,
      job.responsibilities,
      job.requirements,
      job.qualifications,
      [...job.skills].sort(),
    ]),
  );

export const buildCacheKey = (params: {
  cvSha256: string;
  jobHash: string;
  weights: MatchWeights;
  model: string;
}): string =>
  sha256(
    JSON.stringify([
      params.cvSha256,
      params.jobHash,
      params.weights,
      PROMPT_VERSION,
      params.model,
    ]),
  );