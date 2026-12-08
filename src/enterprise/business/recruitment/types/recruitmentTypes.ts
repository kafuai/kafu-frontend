export type MatchWeights = {
  skills: number;
  experience: number;
  education: number;
  requirements: number;
};

export type CriterionScores = MatchWeights;

export type AiAnalysisMode = "manual" | "auto_prescreened" | "auto_all";

export type AiStatus =
  | "not_requested"
  | "pending"
  | "processing"
  | "done"
  | "failed"
  | "skipped_quota";

export type Recommendation =
  | "strong_fit"
  | "potential_fit"
  | "weak_fit"
  | "insufficient_evidence";

export type ApplicationStatus =
  | "new"
  | "reviewed"
  | "shortlisted"
  | "accepted"
  | "rejected";

export interface AssessmentEvidence {
  criterion: keyof MatchWeights;
  quote: string;
  note: string;
}

export interface ParsedProfile {
  totalExperienceYears: number | null;
  education: string[];
  skills: string[];
  recentTitles: string[];
}

/** Validated AI output (scores are per-criterion; the overall score is computed by the backend). */
export interface AiAssessmentOutput {
  scores: CriterionScores;
  matchedSkills: string[];
  notEvidencedSkills: string[];
  strengths: string[];
  gaps: string[];
  experienceAnalysis: string;
  educationAnalysis: string;
  summary: string;
  recommendation: Recommendation;
  evidence: AssessmentEvidence[];
  profile: ParsedProfile;
}

/** Stored in recruitment_applications.ai_assessment (jsonb). The overall score is backend-computed. */
export interface StoredAssessment {
  promptVersion: string;
  model: string;
  generatedAt: string;
  overallScore: number;
  scores: CriterionScores;
  weights: MatchWeights;
  matchedSkills: string[];
  notEvidencedSkills: string[];
  strengths: string[];
  gaps: string[];
  experienceAnalysis: string;
  educationAnalysis: string;
  summary: string;
  recommendation: Recommendation;
  evidence: AssessmentEvidence[];
  profile: ParsedProfile;
  tokens: { input: number | null; output: number | null };
}

/** Owner-editable settings. The monthly AI limit is NOT here: only the platform admin controls it. */
export interface RecruitmentSettings {
  defaultWeights: MatchWeights;
  aiAnalysisMode: AiAnalysisMode;
  prescreenMinScore: number;
  linkedinField: "hidden" | "optional" | "required";
}

export const DEFAULT_RECRUITMENT_SETTINGS: RecruitmentSettings = {
  defaultWeights: { skills: 40, experience: 25, education: 15, requirements: 20 },
  aiAnalysisMode: "auto_prescreened",
  prescreenMinScore: 20,
  linkedinField: "optional",
};