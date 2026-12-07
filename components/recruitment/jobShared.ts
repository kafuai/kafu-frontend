export type Lang = "ar" | "en";
export type JobStatus = "draft" | "active" | "paused" | "closed";
export type QuestionType = "text" | "yes_no" | "single_choice" | "number";

export interface Question {
  id: string;
  type: QuestionType;
  label: string;
  required: boolean;
  options?: string[];
}

export interface Weights {
  skills: number;
  experience: number;
  education: number;
  requirements: number;
}

/** What an applicant sees (also used for the HR preview). */
export interface PublicJobView {
  title: string;
  organizationName: string;
  language: Lang;
  description: string;
  responsibilities: string;
  requirements: string;
  qualifications: string;
  skills: string[];
  location: string | null;
  employmentType: string;
  workplaceType: string;
  expiresAt: string | null;
  linkedinField: "hidden" | "optional" | "required";
  screeningQuestions: Question[];
}

/** Row returned by /api/recruitment/jobs. */
export interface JobRecord {
  id: string;
  department_id: string | null;
  title: string;
  slug: string;
  language: Lang;
  description: string;
  responsibilities: string;
  requirements: string;
  qualifications: string;
  skills: string[];
  location: string | null;
  employment_type: string;
  workplace_type: string;
  positions: number;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string;
  expires_at: string | null;
  status: JobStatus;
  screening_questions: Question[];
  weight_skills: number;
  weight_experience: number;
  weight_education: number;
  weight_requirements: number;
  created_at: string;
  applicants?: number;
  shortlisted?: number;
  is_expired?: boolean;
}

export const DEFAULT_WEIGHTS: Weights = { skills: 40, experience: 25, education: 15, requirements: 20 };

export const EMPLOYMENT_TYPES = ["full_time", "part_time", "contract", "temporary", "internship"] as const;
export const WORKPLACE_TYPES = ["onsite", "remote", "hybrid"] as const;
export const QUESTION_TYPES: QuestionType[] = ["text", "yes_no", "single_choice", "number"];

export const EMPLOYMENT_LABELS: Record<Lang, Record<string, string>> = {
  ar: { full_time: "دوام كامل", part_time: "دوام جزئي", contract: "عقد", temporary: "مؤقت", internship: "تدريب" },
  en: { full_time: "Full-time", part_time: "Part-time", contract: "Contract", temporary: "Temporary", internship: "Internship" },
};

export const WORKPLACE_LABELS: Record<Lang, Record<string, string>> = {
  ar: { onsite: "في المقر", remote: "عن بُعد", hybrid: "هجين" },
  en: { onsite: "On-site", remote: "Remote", hybrid: "Hybrid" },
};

export const STATUS_LABELS: Record<Lang, Record<JobStatus, string>> = {
  ar: { draft: "مسودة", active: "نشطة", paused: "متوقفة مؤقتًا", closed: "مغلقة" },
  en: { draft: "Draft", active: "Active", paused: "Paused", closed: "Closed" },
};

export const QUESTION_TYPE_LABELS: Record<Lang, Record<QuestionType, string>> = {
  ar: { text: "نص", yes_no: "نعم / لا", single_choice: "اختيار واحد", number: "رقم" },
  en: { text: "Text", yes_no: "Yes / No", single_choice: "Single choice", number: "Number" },
};

/** "YYYY-MM-DD" in Riyadh time, for <input type="date">. */
export function toDateInput(iso: string | null): string {
  if (!iso) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}