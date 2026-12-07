import "server-only";

import { getAIServerRuntime } from "@/src/enterprise/ai/server-runtime";

import { AI_MODEL, AI_REASONING_EFFORT } from "./aiConfig";
import {
  ASSISTANT_ACTIONS,
  AssistantOutputError,
  buildAssistantTask,
  parseAssistantOutput,
  type AssistantDraft,
} from "./jobAssistantSchema";

export interface AssistantRequest {
  action: unknown;
  language: unknown;
  prompt?: unknown;
  job?: unknown;
}

export type AssistantResult =
  | { ok: true; draft: AssistantDraft }
  | { ok: false; reason: "invalid_input" | "rate_limited" | "ai_failed" | "invalid_output"; message: string };

/* Best-effort limiter (per server instance). Callers are authenticated owners/admins only;
   input/output sizes are capped below. Move to a durable counter if abuse is ever seen. */
const WINDOW_MS = 60 * 60_000;
const MAX_CALLS = 20;
const calls = new Map<string, number[]>();

function allow(userId: string): boolean {
  const now = Date.now();
  const recent = (calls.get(userId) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_CALLS) {
    calls.set(userId, recent);
    return false;
  }
  recent.push(now);
  calls.set(userId, recent);
  return true;
}

const clip = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

function pickJob(value: unknown) {
  const j = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  return {
    title: clip(j.title, 200),
    description: clip(j.description, 4000),
    responsibilities: clip(j.responsibilities, 3000),
    requirements: clip(j.requirements, 3000),
    qualifications: clip(j.qualifications, 2000),
    skills: Array.isArray(j.skills)
      ? j.skills.filter((s): s is string => typeof s === "string").map((s) => s.trim().slice(0, 60)).slice(0, 40)
      : [],
  };
}

export class JobAssistantService {
  async run(params: {
    userId: string;
    companyId: string;
    organizationId: string;
    request: AssistantRequest;
  }): Promise<AssistantResult> {
    const { request } = params;
    const action = ASSISTANT_ACTIONS.find((a) => a === request.action);
    const language = request.language === "ar" || request.language === "en" ? request.language : null;
    const prompt = clip(request.prompt, 2000);
    const job = pickJob(request.job);

    const invalid = (message: string): AssistantResult => ({ ok: false, reason: "invalid_input", message });

    if (!action || !language) return invalid("Choose an action and the description language.");
    if (action === "generate_job" && prompt.length < 10) {
      return invalid("Describe the role you need (at least 10 characters).");
    }
    if (action === "improve_description" && !job.description) {
      return invalid("Write a description first, then ask the assistant to improve it.");
    }
    if (action !== "generate_job" && action !== "improve_description" && !job.title && !prompt) {
      return invalid("Add a job title (or a short request) so the assistant knows the role.");
    }

    if (!allow(params.userId)) {
      return { ok: false, reason: "rate_limited", message: "Too many assistant requests. Try again later." };
    }

    let text: string;
    try {
      const result = await getAIServerRuntime().groundedAI.generate({
        task: buildAssistantTask(action, language),
        evidence: [
          { id: "HR_REQUEST", source: "HR", label: "HR request", value: prompt || "(no extra request)" },
          { id: "CURRENT_JOB", source: "HR", label: "Current job draft", value: job },
        ],
        context: {
          tenantId: params.companyId,
          companyId: params.companyId,
          userId: params.userId,
          locale: language,
          metadata: { organizationId: params.organizationId },
        },
        instructions:
          "This is a drafting task. You may use general professional knowledge about the role, but never invent company facts. Return ONLY the JSON object requested; do not add evidence ids in brackets.",
        model: AI_MODEL,
        maxOutputTokens: action === "generate_job" ? 3000 : 1500,
        reasoningEffort: AI_REASONING_EFFORT,
      });
      text = result.text;
    } catch (error) {
      console.error("Job assistant provider failed:", error instanceof Error ? error.name : "unknown");
      return { ok: false, reason: "ai_failed", message: "The AI assistant is unavailable right now." };
    }

    try {
      return { ok: true, draft: parseAssistantOutput(text, action) };
    } catch (error) {
      if (error instanceof AssistantOutputError) {
        return { ok: false, reason: "invalid_output", message: "The assistant returned an unusable draft. Try again." };
      }
      throw error;
    }
  }
}