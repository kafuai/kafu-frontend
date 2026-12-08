import { normalizeSkills, validateQuestions, JOB_TEXT_LIMITS } from "../utils/jobValidation";
import type { Lang, ScreeningQuestion } from "../utils/jobValidation";

export const ASSISTANT_ACTIONS = [
  "generate_job",
  "improve_description",
  "suggest_skills",
  "suggest_requirements",
  "suggest_screening_questions",
] as const;

export type AssistantAction = (typeof ASSISTANT_ACTIONS)[number];

/** Editable draft returned to the HR form. Nothing here is saved or published automatically. */
export interface AssistantDraft {
  title?: string;
  description?: string;
  responsibilities?: string;
  requirements?: string;
  qualifications?: string;
  skills?: string[];
  screeningQuestions?: ScreeningQuestion[];
}

export class AssistantOutputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AssistantOutputError";
  }
}

const QUESTIONS_SHAPE =
  '[{"type":"text"|"yes_no"|"single_choice"|"number","label":string,"required":boolean,"options":[string]}]';

const SHAPES: Record<AssistantAction, string> = {
  generate_job: `{"title":string,"description":string,"responsibilities":string,"requirements":string,"qualifications":string,"skills":[string],"screening_questions":${QUESTIONS_SHAPE}}`,
  improve_description: '{"description":string}',
  suggest_skills: '{"skills":[string]}',
  suggest_requirements: '{"requirements":string}',
  suggest_screening_questions: `{"screening_questions":${QUESTIONS_SHAPE}}`,
};

const GOALS: Record<AssistantAction, string> = {
  generate_job:
    "Create a complete first draft of the job posting from the HR request. The description is a short professional overview (about 60-100 words).",
  improve_description:
    "Rewrite the current description so it is clearer, well structured and professional. Keep every fact; do not add new facts.",
  suggest_skills:
    "Suggest the skills a strong candidate for this role should have (tools, technical and role-specific skills).",
  suggest_requirements:
    "Suggest clear, verifiable requirements (experience, knowledge, tools) for this role.",
  suggest_screening_questions:
    "Suggest screening questions that help HR shortlist candidates for this role. Keep them objective and answerable in a few words.",
};

export function buildAssistantTask(action: AssistantAction, language: Lang): string {
  const lang = language === "ar" ? "Arabic" : "English";
  return `
You are an HR writing assistant for a company in Saudi Arabia drafting a job posting.
${GOALS[action]}
Return ONLY one JSON object (no prose, no markdown fences) with exactly this shape:
${SHAPES[action]}
Rules:
- Write EVERY text value in ${lang}, whatever language the HR request is written in. Keep widely used tool and technology names as they are.
- Multi-line text fields: one item per line, each starting with "- ".
- skills: concrete, short (1-4 words), at most 15. screening_questions: at most 6; add "options" only for single_choice (2-6 choices).
- Use only the HR request, the current job and general professional knowledge of the role. Do NOT invent company facts, salary, benefits, locations or deadlines.
- Do not include requirements about age, gender, religion, marital status or appearance. Mention nationality only if the HR request explicitly asks for it.
`.trim();
}

/* ------------------------------ parsing ------------------------------ */

function bodyText(value: unknown, max: number): string | undefined {
  if (typeof value === "string") {
    const t = value.trim().slice(0, max);
    return t || undefined;
  }
  if (Array.isArray(value)) {
    const lines = value
      .filter((v): v is string => typeof v === "string")
      .map((v) => v.trim())
      .filter(Boolean)
      .map((v) => (v.startsWith("- ") ? v : `- ${v}`));
    const t = lines.join("\n").slice(0, max);
    return t || undefined;
  }
  return undefined;
}

function questions(value: unknown): ScreeningQuestion[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out: ScreeningQuestion[] = [];
  for (const raw of value.slice(0, 10)) {
    const result = validateQuestions([raw]);
    if (result.ok) out.push(result.value[0]);
  }
  return out.length ? out : undefined;
}

export function parseAssistantOutput(rawText: string, action: AssistantAction): AssistantDraft {
  const start = rawText.indexOf("{");
  const end = rawText.lastIndexOf("}");
  if (start === -1 || end <= start) throw new AssistantOutputError("No JSON object in AI output.");

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawText.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    throw new AssistantOutputError("AI output is not valid JSON.");
  }

  const draft: AssistantDraft = {};
  const full = action === "generate_job";

  if (full) {
    const title = typeof parsed.title === "string" ? parsed.title.trim().slice(0, 200) : "";
    if (title) draft.title = title;
  }
  if (full || action === "improve_description") {
    const v = bodyText(parsed.description, JOB_TEXT_LIMITS.description);
    if (v) draft.description = v;
  }
  if (full) {
    const r = bodyText(parsed.responsibilities, JOB_TEXT_LIMITS.responsibilities);
    if (r) draft.responsibilities = r;
    const q = bodyText(parsed.qualifications, JOB_TEXT_LIMITS.qualifications);
    if (q) draft.qualifications = q;
  }
  if (full || action === "suggest_requirements") {
    const v = bodyText(parsed.requirements, JOB_TEXT_LIMITS.requirements);
    if (v) draft.requirements = v;
  }
  if (full || action === "suggest_skills") {
    const skills = normalizeSkills(parsed.skills).slice(0, 15);
    if (skills.length) draft.skills = skills;
  }
  if (full || action === "suggest_screening_questions") {
    const q = questions(parsed.screening_questions);
    if (q) draft.screeningQuestions = q;
  }

  if (Object.keys(draft).length === 0) throw new AssistantOutputError("AI output had no usable content.");
  return draft;
}