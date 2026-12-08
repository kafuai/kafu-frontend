import { randomBytes } from "node:crypto";

import type { MatchWeights } from "../types/recruitmentTypes";
import { validateWeights } from "./matchingScore";

export const EMPLOYMENT_TYPES = ["full_time", "part_time", "contract", "temporary", "internship"] as const;
export const WORKPLACE_TYPES = ["onsite", "remote", "hybrid"] as const;
export const QUESTION_TYPES = ["text", "yes_no", "single_choice", "number"] as const;
export const JOB_STATUSES = ["draft", "active", "paused", "closed"] as const;

export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];
export type WorkplaceType = (typeof WORKPLACE_TYPES)[number];
export type QuestionType = (typeof QUESTION_TYPES)[number];
export type JobStatus = (typeof JOB_STATUSES)[number];
export type JobAction = "publish" | "activate" | "pause" | "close";
export type Lang = "ar" | "en";

export interface ScreeningQuestion {
  id: string;
  type: QuestionType;
  label: string;
  required: boolean;
  options?: string[];
}

export interface JobInput {
  title: string;
  language: Lang;
  departmentId: string | null;
  description: string;
  responsibilities: string;
  requirements: string;
  qualifications: string;
  skills: string[];
  location: string | null;
  employmentType: EmploymentType;
  workplaceType: WorkplaceType;
  positions: number;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string;
  expiresAt: string | null;
  screeningQuestions: ScreeningQuestion[];
  weights: MatchWeights;
}

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; errors: string[] };

export const JOB_TEXT_LIMITS = {
  description: 8000,
  responsibilities: 6000,
  requirements: 6000,
  qualifications: 4000,
} as const;

export const MAX_SKILLS = 40;
export const MAX_QUESTIONS = 15;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const bad = <T>(...errors: string[]): ValidationResult<T> => ({ ok: false, errors });

/* ------------------------------- skills ------------------------------- */

export function normalizeSkills(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of value) {
    if (typeof raw !== "string") continue;
    const skill = raw.replace(/\s+/g, " ").trim().slice(0, 60);
    const key = skill.toLowerCase();
    if (!skill || seen.has(key)) continue;
    seen.add(key);
    out.push(skill);
    if (out.length >= MAX_SKILLS) break;
  }
  return out;
}

/* --------------------------- screening questions --------------------------- */

export function validateQuestions(value: unknown): ValidationResult<ScreeningQuestion[]> {
  if (!Array.isArray(value)) return bad("Screening questions must be a list.");
  if (value.length > MAX_QUESTIONS) return bad(`You can add up to ${MAX_QUESTIONS} screening questions.`);

  const errors: string[] = [];
  const seen = new Set<string>();
  const out: ScreeningQuestion[] = [];

  value.forEach((raw, index) => {
    const n = index + 1;
    if (!isRecord(raw)) {
      errors.push(`Question ${n} is invalid.`);
      return;
    }

    const type = QUESTION_TYPES.find((t) => t === raw.type);
    const label = typeof raw.label === "string" ? raw.label.trim() : "";
    if (!type) errors.push(`Question ${n}: invalid type.`);
    if (!label || label.length > 300) errors.push(`Question ${n}: text is required (max 300 characters).`);

    let id = typeof raw.id === "string" ? raw.id.trim() : "";
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(id) || seen.has(id)) id = `q${randomBytes(4).toString("hex")}`;

    let options: string[] | undefined;
    if (type === "single_choice") {
      const list = Array.isArray(raw.options) ? raw.options : [];
      options = [
        ...new Set(
          list
            .filter((o): o is string => typeof o === "string")
            .map((o) => o.trim().slice(0, 100))
            .filter(Boolean),
        ),
      ];
      if (options.length < 2 || options.length > 10) errors.push(`Question ${n}: provide 2 to 10 choices.`);
    }

    if (!type || !label) return;
    seen.add(id);
    out.push({ id, type, label, required: raw.required === true, ...(options ? { options } : {}) });
  });

  return errors.length ? { ok: false, errors } : { ok: true, value: out };
}

/* ------------------------------ job payload ------------------------------ */

export function validateJobInput(
  body: unknown,
  mode: "create" | "update",
): ValidationResult<Partial<JobInput>> {
  if (!isRecord(body)) return bad("Invalid request body.");

  const errors: string[] = [];
  const out: Partial<JobInput> = {};
  const has = (key: string) => body[key] !== undefined;

  if (mode === "create" || has("title")) {
    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (!title || title.length > 200) errors.push("Job title is required (max 200 characters).");
    else out.title = title;
  }

  if (has("language")) {
    if (body.language === "ar" || body.language === "en") out.language = body.language;
    else errors.push("Invalid language.");
  }

  if (has("departmentId")) {
    const d = body.departmentId;
    if (d === null || d === "") out.departmentId = null;
    else if (typeof d === "string" && UUID_RE.test(d)) out.departmentId = d;
    else errors.push("Invalid department.");
  }

  const text = (key: keyof typeof JOB_TEXT_LIMITS) => {
    if (!has(key)) return;
    const value = body[key];
    const max = JOB_TEXT_LIMITS[key];
    if (typeof value === "string" && value.length <= max) out[key] = value.trim();
    else errors.push(`${key} must be text of up to ${max} characters.`);
  };
  text("description");
  text("responsibilities");
  text("requirements");
  text("qualifications");

  if (has("skills")) {
    if (Array.isArray(body.skills)) out.skills = normalizeSkills(body.skills);
    else errors.push("Skills must be a list.");
  }

  if (has("location")) {
    const l = body.location;
    if (l === null || l === "") out.location = null;
    else if (typeof l === "string" && l.trim().length <= 120) out.location = l.trim();
    else errors.push("Location is too long (max 120 characters).");
  }

  if (has("employmentType")) {
    const v = EMPLOYMENT_TYPES.find((t) => t === body.employmentType);
    if (v) out.employmentType = v;
    else errors.push("Invalid employment type.");
  }

  if (has("workplaceType")) {
    const v = WORKPLACE_TYPES.find((t) => t === body.workplaceType);
    if (v) out.workplaceType = v;
    else errors.push("Invalid workplace type.");
  }

  if (has("positions")) {
    const n = body.positions;
    if (typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 1000) out.positions = n;
    else errors.push("Number of positions must be a whole number from 1 to 1000.");
  }

  const money = (key: "salaryMin" | "salaryMax") => {
    if (!has(key)) return;
    const v = body[key];
    if (v === null || v === "") out[key] = null;
    else if (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 10_000_000) out[key] = v;
    else errors.push("Salary values must be positive numbers.");
  };
  money("salaryMin");
  money("salaryMax");
  if (out.salaryMin != null && out.salaryMax != null && out.salaryMax < out.salaryMin) {
    errors.push("Maximum salary cannot be lower than the minimum.");
  }

  if (has("salaryCurrency")) {
    const c = body.salaryCurrency;
    if (typeof c === "string" && /^[A-Za-z]{3}$/.test(c.trim())) out.salaryCurrency = c.trim().toUpperCase();
    else errors.push("Currency must be a 3-letter code.");
  }

  if (has("expiresAt")) {
    const v = body.expiresAt;
    if (v === null || v === "") out.expiresAt = null;
    else if (typeof v === "string") {
      const iso = /^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T23:59:59+03:00` : v;
      const time = Date.parse(iso);
      if (Number.isNaN(time)) errors.push("Invalid expiration date.");
      else out.expiresAt = new Date(time).toISOString();
    } else errors.push("Invalid expiration date.");
  }

  if (has("screeningQuestions")) {
    const q = validateQuestions(body.screeningQuestions);
    if (q.ok) out.screeningQuestions = q.value;
    else errors.push(...q.errors);
  }

  if (has("weights")) {
    const w = validateWeights(body.weights);
    if (w) out.weights = w;
    else errors.push("Matching weights must be whole numbers that add up to 100.");
  }

  return errors.length ? { ok: false, errors } : { ok: true, value: out };
}

/* ------------------------------ status flow ------------------------------ */

export const STATUS_ACTIONS: Record<JobAction, { from: readonly JobStatus[]; to: JobStatus }> = {
  publish: { from: ["draft"], to: "active" },
  activate: { from: ["paused", "closed"], to: "active" },
  pause: { from: ["active"], to: "paused" },
  close: { from: ["active", "paused"], to: "closed" },
};

export const isJobAction = (v: unknown): v is JobAction =>
  typeof v === "string" && Object.prototype.hasOwnProperty.call(STATUS_ACTIONS, v);

/** Everything the public page and the AI matching rely on must exist before a job goes live. */
export function validateForPublish(job: {
  title: string;
  description: string;
  requirements: string;
  skills: string[];
  expires_at: string | null;
}): string[] {
  const errors: string[] = [];
  if (!job.title.trim()) errors.push("Add a job title before publishing.");
  if (job.description.trim().length < 30) errors.push("Add a job description (at least 30 characters) before publishing.");
  if (!job.requirements.trim()) errors.push("Add the job requirements before publishing.");
  if (job.skills.length === 0) errors.push("Add at least one skill before publishing (it is used for AI matching).");
  if (job.expires_at && Date.parse(job.expires_at) <= Date.now()) errors.push("The expiration date has already passed.");
  return errors;
}

/* ------------------- public application (applicant side) ------------------- */

const M = {
  name: { en: "Full name is required.", ar: "الاسم الكامل مطلوب." },
  email: { en: "Enter a valid email address.", ar: "أدخل بريدًا إلكترونيًا صحيحًا." },
  phone: { en: "Enter a valid phone number.", ar: "أدخل رقم هاتف صحيحًا." },
  linkedinRequired: { en: "LinkedIn profile is required.", ar: "رابط لينكدإن مطلوب." },
  linkedinInvalid: { en: "Enter a valid LinkedIn profile link.", ar: "أدخل رابط لينكدإن صحيحًا." },
  required: { en: "This question is required: ", ar: "هذا السؤال مطلوب: " },
  invalid: { en: "Invalid answer for: ", ar: "إجابة غير صحيحة للسؤال: " },
} as const;

const normalizeDigits = (text: string): string =>
  text
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));

export interface ApplicantInput {
  fullName: unknown;
  email: unknown;
  phone: unknown;
  linkedin: unknown;
}

export interface ApplicantValue {
  fullName: string;
  email: string;
  phone: string;
  linkedinUrl: string | null;
}

export function validateApplicant(
  input: ApplicantInput,
  linkedinMode: "hidden" | "optional" | "required",
  lang: Lang,
): ValidationResult<ApplicantValue> {
  const errors: string[] = [];

  const fullName = typeof input.fullName === "string" ? input.fullName.replace(/\s+/g, " ").trim() : "";
  if (!fullName || fullName.length > 200) errors.push(M.name[lang]);

  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) errors.push(M.email[lang]);

  const phone = typeof input.phone === "string" ? normalizeDigits(input.phone).trim() : "";
  const digits = phone.replace(/\D/g, "");
  if (!/^[+0-9\s().-]+$/.test(phone) || digits.length < 7 || digits.length > 15) errors.push(M.phone[lang]);

  let linkedinUrl: string | null = null;
  const rawLinkedin = typeof input.linkedin === "string" ? input.linkedin.trim() : "";
  if (linkedinMode !== "hidden" && rawLinkedin) {
    try {
      const url = new URL(/^https?:\/\//i.test(rawLinkedin) ? rawLinkedin : `https://${rawLinkedin}`);
      const host = url.hostname.toLowerCase();
      if ((host === "linkedin.com" || host.endsWith(".linkedin.com")) && url.href.length <= 300) {
        linkedinUrl = url.href;
      } else errors.push(M.linkedinInvalid[lang]);
    } catch {
      errors.push(M.linkedinInvalid[lang]);
    }
  } else if (linkedinMode === "required") {
    errors.push(M.linkedinRequired[lang]);
  }

  return errors.length
    ? { ok: false, errors }
    : { ok: true, value: { fullName, email, phone, linkedinUrl } };
}

export interface StoredAnswer {
  questionId: string;
  label: string;
  type: QuestionType;
  answer: string | number;
}

/** Answers are matched to the JOB's questions only; unknown ids are ignored, labels are copied for history. */
export function validateScreeningAnswers(
  questions: ScreeningQuestion[],
  raw: unknown,
  lang: Lang,
): ValidationResult<StoredAnswer[]> {
  const given = new Map<string, unknown>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (isRecord(item) && typeof item.questionId === "string") given.set(item.questionId, item.answer);
    }
  }

  const errors: string[] = [];
  const out: StoredAnswer[] = [];

  for (const q of questions) {
    const v = given.get(q.id);
    const empty = v === undefined || v === null || (typeof v === "string" && v.trim() === "");
    if (empty) {
      if (q.required) errors.push(`${M.required[lang]}${q.label}`);
      continue;
    }

    let answer: string | number | null = null;
    switch (q.type) {
      case "text":
        if (typeof v === "string") answer = v.trim().slice(0, 1000);
        break;
      case "yes_no":
        if (v === true || v === "yes") answer = "yes";
        else if (v === false || v === "no") answer = "no";
        break;
      case "single_choice":
        if (typeof v === "string" && q.options?.includes(v)) answer = v;
        break;
      case "number": {
        const n = typeof v === "number" ? v : typeof v === "string" ? Number(normalizeDigits(v).trim()) : NaN;
        if (Number.isFinite(n) && Math.abs(n) <= 1e9) answer = n;
        break;
      }
    }

    if (answer === null) errors.push(`${M.invalid[lang]}${q.label}`);
    else out.push({ questionId: q.id, label: q.label, type: q.type, answer });
  }

  return errors.length ? { ok: false, errors } : { ok: true, value: out };
}