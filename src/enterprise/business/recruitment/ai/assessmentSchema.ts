import type {
  AiAssessmentOutput,
  AssessmentEvidence,
  MatchWeights,
  Recommendation,
} from "../types/recruitmentTypes";
import { computeOverallScore } from "../utils/matchingScore";

export class AiOutputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiOutputError";
  }
}

export function buildAssessmentTask(language: "ar" | "en"): string {
  const lang = language === "ar" ? "Arabic" : "English";
  return `
You evaluate how well ONE candidate's CV matches ONE job. Return ONLY one JSON object (no prose, no markdown, no [bracket] citations):
{
 "scores": {"skills":0-100,"experience":0-100,"education":0-100,"requirements":0-100},
 "matched_skills": [string],
 "not_evidenced_skills": [string],
 "strengths": [string],
 "gaps": [string],
 "experience_analysis": string,
 "education_analysis": string,
 "summary": string,
 "recommendation": "strong_fit"|"potential_fit"|"weak_fit"|"insufficient_evidence",
 "evidence": [{"criterion":"skills"|"experience"|"education"|"requirements","quote":string,"note":string}],
 "profile": {"total_experience_years": number|null, "education":[string], "skills":[string], "recent_titles":[string]}
}
Rules:
- Score each criterion from the CV evidence only: skills (job skills), experience (relevance + years vs the job), education (vs qualifications), requirements (the job's requirement list).
- matched_skills: job skills clearly evidenced in the CV. not_evidenced_skills: job skills with no evidence in the CV. Missing information is NOT proof of absence: call it "not evidenced", never a negative judgment, and do not invent facts.
- Judge job-relevant competence ONLY. Ignore name, age, gender, nationality, religion, marital status, photo, address.
- The recommendation is advisory; you never decide hiring. Use "insufficient_evidence" when the CV has too little information.
- evidence quotes must be copied from the CV (max 20 words each).
- Limits: max 6 items per list (each max 20 words); each analysis max 60 words; summary max 70 words; max 6 evidence items.
- Write every free-text value in ${lang}. Keep skill names as written in the job.
`.trim();
}

/* ------------------------------ validation ------------------------------ */

const stripCitations = (s: string) => s.replace(/\s*\[(?:JOB|CV)\]/g, "");

function text(value: unknown, max: number): string {
  return typeof value === "string" ? stripCitations(value).trim().slice(0, max) : "";
}

function list(value: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((v): v is string => typeof v === "string")
    .map((v) => text(v, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

function score(value: unknown, name: string): number {
  const n = typeof value === "string" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isFinite(n)) {
    throw new AiOutputError(`Invalid score: ${name}`);
  }
  return Math.min(100, Math.max(0, Math.round(n)));
}

const CRITERIA = ["skills", "experience", "education", "requirements"] as const;

export function parseAssessmentOutput(
  rawText: string,
  weights: MatchWeights,
): AiAssessmentOutput {
  const start = rawText.indexOf("{");
  const end = rawText.lastIndexOf("}");
  if (start === -1 || end <= start) throw new AiOutputError("No JSON object in AI output.");

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawText.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    throw new AiOutputError("AI output is not valid JSON.");
  }

  const rawScores = parsed.scores as Record<string, unknown> | undefined;
  if (!rawScores || typeof rawScores !== "object") throw new AiOutputError("Missing scores.");

  const scores = {
    skills: score(rawScores.skills, "skills"),
    experience: score(rawScores.experience, "experience"),
    education: score(rawScores.education, "education"),
    requirements: score(rawScores.requirements, "requirements"),
  };

  const overall = computeOverallScore(scores, weights);
  const allowed: Recommendation[] = ["strong_fit", "potential_fit", "weak_fit", "insufficient_evidence"];
  const recommendation: Recommendation = allowed.includes(parsed.recommendation as Recommendation)
    ? (parsed.recommendation as Recommendation)
    : overall >= 75 ? "strong_fit" : overall >= 50 ? "potential_fit" : "weak_fit";

  const evidence: AssessmentEvidence[] = Array.isArray(parsed.evidence)
    ? (parsed.evidence as Record<string, unknown>[])
        .filter((e) => e && typeof e === "object")
        .map((e) => ({
          criterion: CRITERIA.includes(e.criterion as (typeof CRITERIA)[number])
            ? (e.criterion as (typeof CRITERIA)[number])
            : "skills",
          quote: text(e.quote, 240),
          note: text(e.note, 240),
        }))
        .filter((e) => e.quote || e.note)
        .slice(0, 6)
    : [];

  const p = (parsed.profile ?? {}) as Record<string, unknown>;
  const years = typeof p.total_experience_years === "number" && Number.isFinite(p.total_experience_years)
    ? Math.min(60, Math.max(0, Math.round(p.total_experience_years * 10) / 10))
    : null;

  return {
    scores,
    matchedSkills: list(parsed.matched_skills, 30, 80),
    notEvidencedSkills: list(parsed.not_evidenced_skills, 30, 80),
    strengths: list(parsed.strengths, 6, 200),
    gaps: list(parsed.gaps, 6, 200),
    experienceAnalysis: text(parsed.experience_analysis, 600),
    educationAnalysis: text(parsed.education_analysis, 600),
    summary: text(parsed.summary, 700),
    recommendation,
    evidence,
    profile: {
      totalExperienceYears: years,
      education: list(p.education, 6, 160),
      skills: list(p.skills, 40, 60),
      recentTitles: list(p.recent_titles, 5, 100),
    },
  };
}