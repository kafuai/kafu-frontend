import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

import { getAIServerRuntime } from "@/src/enterprise/ai/server-runtime";

import {
  DEFAULT_RECRUITMENT_SETTINGS,
  type AiAnalysisMode,
  type RecruitmentSettings,
  type StoredAssessment,
} from "../types/recruitmentTypes";
import { prepareCvForAI } from "../utils/cvPrepare";
import {
  PROMPT_VERSION,
  buildCacheKey,
  buildJobHash,
  computeOverallScore,
  validateWeights,
} from "../utils/matchingScore";
import {
  AiOutputError,
  buildAssessmentTask,
  parseAssessmentOutput,
} from "./assessmentSchema";

/* ------------------------- cost-control configuration ------------------------- */
// RECRUITMENT_AI_MODEL: use a cheaper model than the global OPENAI_MODEL (unset = global model).
// RECRUITMENT_AI_REASONING_EFFORT: minimal | low | medium | high. Set ONLY if the model supports
// reasoning (e.g. the gpt-5 family); unset = parameter not sent.
import {
  AI_MODEL as MODEL,
  AI_MODEL_LABEL as MODEL_LABEL,
  AI_REASONING_EFFORT as REASONING_EFFORT,
} from "./aiConfig";

/* ------------------------- cost-control configuration ------------------------- */
const MAX_OUTPUT_TOKENS = 3000;
const STALE_PROCESSING_MS = 10 * 60_000;


export type AnalyzeOutcome =
  | { outcome: "done"; overallScore: number }
  | { outcome: "cached"; overallScore: number }
  | { outcome: "skipped_quota" }
  | { outcome: "not_claimable" }
  | { outcome: "failed"; reason: string };

const clip = (value: string | null | undefined, max: number) => (value ?? "").slice(0, max);

export class RecruitmentAIService {
  constructor(private readonly admin: SupabaseClient) {}

  /** Owner-editable settings only. The monthly limit is NOT here: the platform admin controls it. */
  async loadSettings(organizationId: string): Promise<RecruitmentSettings> {
    const { data } = await this.admin
      .from("recruitment_settings")
      .select(
        "default_weight_skills,default_weight_experience,default_weight_education,default_weight_requirements,ai_analysis_mode,prescreen_min_score,linkedin_field",
      )
      .eq("organization_id", organizationId)
      .maybeSingle();

    if (!data) return DEFAULT_RECRUITMENT_SETTINGS;
    return {
      defaultWeights: {
        skills: data.default_weight_skills,
        experience: data.default_weight_experience,
        education: data.default_weight_education,
        requirements: data.default_weight_requirements,
      },
      aiAnalysisMode: data.ai_analysis_mode as AiAnalysisMode,
      prescreenMinScore: data.prescreen_min_score,
      linkedinField: data.linkedin_field,
    };
  }

  /** Read-only usage for the organization (owners see it; only the platform admin can change the limit). */
  async getQuotaStatus(organizationId: string) {
    const { data } = await this.admin
      .rpc("recruitment_ai_quota_overview", { p_organization_id: organizationId })
      .maybeSingle<{ monthly_limit: number; used_count: number; period: string }>();
    const limit = data?.monthly_limit ?? 0;
    const used = data?.used_count ?? 0;
    return { limit, used, remaining: Math.max(limit - used, 0), period: data?.period ?? null };
  }

  /**
   * Analyze ONE application. Every query is scoped by organizationId and the job is loaded
   * through the application's own job_id, so ids from different tenants can never be mixed.
   * `force` allows re-analysis of an already analyzed application (e.g. after the job changed);
   * if nothing relevant changed, the cache returns the stored result at zero AI cost.
   */
  async analyzeApplication(params: {
    organizationId: string;
    applicationId: string;
    force?: boolean;
  }): Promise<AnalyzeOutcome> {
    const { organizationId, applicationId, force = false } = params;

    const { data: app } = await this.admin
      .from("recruitment_applications")
      .select("id,company_id,job_id,full_name,cv_sha256,cv_text,ai_status,ai_attempts,ai_cache_key,match_score")
      .eq("id", applicationId)
      .eq("organization_id", organizationId)
      .maybeSingle();
    if (!app) return { outcome: "not_claimable" };

    const { data: job } = await this.admin
      .from("recruitment_jobs")
      .select(
        "title,language,description,responsibilities,requirements,qualifications,skills,weight_skills,weight_experience,weight_education,weight_requirements",
      )
      .eq("id", app.job_id)
      .eq("organization_id", organizationId)
      .maybeSingle();
    if (!job) return { outcome: "not_claimable" };

    if (!app.cv_text) {
      await this.fail(organizationId, app.id, "no_cv_text");
      return { outcome: "failed", reason: "no_cv_text" };
    }

    const weights = validateWeights({
      skills: job.weight_skills,
      experience: job.weight_experience,
      education: job.weight_education,
      requirements: job.weight_requirements,
    });
    if (!weights) {
      await this.fail(organizationId, app.id, "invalid_weights");
      return { outcome: "failed", reason: "invalid_weights" };
    }

    /* 1) cache: same CV + same job criteria + same weights + same prompt/model => no AI call */
    const cacheKey = buildCacheKey({
      cvSha256: app.cv_sha256,
      jobHash: buildJobHash({
        title: job.title,
        description: job.description,
        responsibilities: job.responsibilities,
        requirements: job.requirements,
        qualifications: job.qualifications,
        skills: job.skills ?? [],
      }),
      weights,
      model: MODEL_LABEL,
    });

    if (app.ai_status === "done" && app.ai_cache_key === cacheKey) {
      return { outcome: "cached", overallScore: Number(app.match_score) };
    }

    /* 2) claim (prevents double processing / double billing) */
    const claimable = force
      ? "not_requested,pending,failed,skipped_quota,done"
      : "not_requested,pending,failed,skipped_quota";
    const staleBefore = new Date(Date.now() - STALE_PROCESSING_MS).toISOString();
    const { data: claimed } = await this.admin
      .from("recruitment_applications")
      .update({
        ai_status: "processing",
        ai_started_at: new Date().toISOString(),
        ai_error: null,
        ai_attempts: (app.ai_attempts ?? 0) + 1,
      })
      .eq("id", app.id)
      .eq("organization_id", organizationId)
      .or(`ai_status.in.(${claimable}),and(ai_status.eq.processing,ai_started_at.lt.${staleBefore})`)
      .select("id")
      .maybeSingle();
    if (!claimed) return { outcome: "not_claimable" };

    /* 3) monthly quota. The limit is set by the PLATFORM ADMIN and read inside the DB function. */
    const { data: allowed } = await this.admin.rpc("recruitment_consume_ai_quota", {
      p_organization_id: organizationId,
    });
    if (allowed !== true) {
      await this.admin
        .from("recruitment_applications")
        .update({ ai_status: "skipped_quota", updated_at: new Date().toISOString() })
        .eq("id", app.id)
        .eq("organization_id", organizationId);
      return { outcome: "skipped_quota" };
    }

    /* 4) ONE compact AI call (extraction + criterion scoring together) */
    let resultText: string;
    let usage: { inputTokens?: number; outputTokens?: number } | undefined;
    try {
      const result = await getAIServerRuntime().groundedAI.generate({
        task: buildAssessmentTask(job.language === "ar" ? "ar" : "en"),
        evidence: [
          {
            id: "JOB",
            source: "Job",
            label: "Job criteria",
            value: {
              title: job.title,
              skills: (job.skills ?? []).slice(0, 40),
              requirements: clip(job.requirements, 1500),
              qualifications: clip(job.qualifications, 800),
              responsibilities: clip(job.responsibilities, 1200),
              description: clip(job.description, 800),
            },
          },
          {
            id: "CV",
            source: "Candidate CV",
            label: "CV text (identifiers removed)",
            value: prepareCvForAI(app.cv_text, app.full_name),
          },
        ],
        context: {
          tenantId: app.company_id,
          companyId: app.company_id,
          locale: job.language,
          metadata: { organizationId },
        },
        instructions: "Return ONLY the JSON object requested in the task. Do not add evidence ids in brackets.",
        model: MODEL,
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        reasoningEffort: REASONING_EFFORT,
      });
      resultText = result.text;
      usage = result.usage;
    } catch (error) {
      // Provider failure before any usable answer: give the quota unit back.
      await this.admin.rpc("recruitment_refund_ai_quota", { p_organization_id: organizationId });
      console.error("Recruitment AI provider failed:", error instanceof Error ? error.name : "unknown");
      await this.fail(organizationId, app.id, "provider_error");
      return { outcome: "failed", reason: "provider_error" };
    }

    /* 5) validate + backend score */
    let parsed;
    try {
      parsed = parseAssessmentOutput(resultText, weights);
    } catch (error) {
      const reason = error instanceof AiOutputError ? "invalid_output" : "unknown";
      await this.fail(organizationId, app.id, reason);
      return { outcome: "failed", reason };
    }
    const overall = computeOverallScore(parsed.scores, weights);

    /* 6) persist (one UPDATE on the application row) */
    const assessment: StoredAssessment = {
      promptVersion: PROMPT_VERSION,
      model: MODEL_LABEL,
      generatedAt: new Date().toISOString(),
      overallScore: overall,
      scores: parsed.scores,
      weights,
      matchedSkills: parsed.matchedSkills,
      notEvidencedSkills: parsed.notEvidencedSkills,
      strengths: parsed.strengths,
      gaps: parsed.gaps,
      experienceAnalysis: parsed.experienceAnalysis,
      educationAnalysis: parsed.educationAnalysis,
      summary: parsed.summary,
      recommendation: parsed.recommendation,
      evidence: parsed.evidence,
      profile: parsed.profile,
      tokens: { input: usage?.inputTokens ?? null, output: usage?.outputTokens ?? null },
    };

    const { error: saveError } = await this.admin
      .from("recruitment_applications")
      .update({
        ai_status: "done",
        ai_error: null,
        match_score: overall,
        ai_assessment: assessment,
        ai_cache_key: cacheKey,
        updated_at: new Date().toISOString(),
      })
      .eq("id", app.id)
      .eq("organization_id", organizationId);
    if (saveError) {
      await this.fail(organizationId, app.id, "save_failed");
      return { outcome: "failed", reason: "save_failed" };
    }

    return { outcome: "done", overallScore: overall };
  }

  /** Bounded-concurrency batch for "Analyze selected". Quota still applies per application. */
  async analyzeMany(params: {
    organizationId: string;
    applicationIds: string[];
    force?: boolean;
    concurrency?: number;
  }): Promise<Record<string, AnalyzeOutcome>> {
    const results: Record<string, AnalyzeOutcome> = {};
    const queue = [...new Set(params.applicationIds)].slice(0, 50);
    const workers = Array.from({ length: Math.min(params.concurrency ?? 2, queue.length) }, async () => {
      for (let id = queue.shift(); id; id = queue.shift()) {
        results[id] = await this.analyzeApplication({
          organizationId: params.organizationId,
          applicationId: id,
          force: params.force,
        });
      }
    });
    await Promise.all(workers);
    return results;
  }

  /** Stores a short machine code only - never CV content or provider messages. */
  private async fail(organizationId: string, applicationId: string, reason: string) {
    await this.admin
      .from("recruitment_applications")
      .update({ ai_status: "failed", ai_error: reason, updated_at: new Date().toISOString() })
      .eq("id", applicationId)
      .eq("organization_id", organizationId);
  }
}