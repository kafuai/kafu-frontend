import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { RecruitmentSettings } from "../types/recruitmentTypes";
import { JobManagerError } from "./jobManager";

/**
 * Writes the OWNER-editable columns only. The admin-controlled quota columns
 * (monthly_ai_limit, ai_used, ai_period_start, quota_*) are never part of this payload,
 * so an owner can never change their own limit through this path.
 */
export class SettingsManager {
  constructor(private readonly admin: SupabaseClient) {}

  async save(organizationId: string, userId: string, input: Partial<RecruitmentSettings>) {
    const row: Record<string, unknown> = {
      organization_id: organizationId,
      updated_by: userId,
      updated_at: new Date().toISOString(),
    };

    if (input.defaultWeights) {
      row.default_weight_skills = input.defaultWeights.skills;
      row.default_weight_experience = input.defaultWeights.experience;
      row.default_weight_education = input.defaultWeights.education;
      row.default_weight_requirements = input.defaultWeights.requirements;
    }
    if (input.aiAnalysisMode) row.ai_analysis_mode = input.aiAnalysisMode;
    if (input.prescreenMinScore !== undefined) row.prescreen_min_score = input.prescreenMinScore;
    if (input.linkedinField) row.linkedin_field = input.linkedinField;

    const { error } = await this.admin
      .from("recruitment_settings")
      .upsert(row, { onConflict: "organization_id" });

    if (error) {
      if (error.code === "23514") throw new JobManagerError("invalid", "Invalid settings values.");
      throw new Error(error.message);
    }
  }
}