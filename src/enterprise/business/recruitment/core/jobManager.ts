import "server-only";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";

import { DEFAULT_RECRUITMENT_SETTINGS } from "../types/recruitmentTypes";
import {
  JOB_STATUSES,
  STATUS_ACTIONS,
  validateForPublish,
  type JobAction,
  type JobInput,
  type JobStatus,
} from "../utils/jobValidation";
import { buildJobSlug } from "../utils/slug";

export const JOB_COLUMNS =
  "id,organization_id,company_id,department_id,title,slug,language,description,responsibilities,requirements,qualifications,skills,location,employment_type,workplace_type,positions,salary_min,salary_max,salary_currency,expires_at,status,screening_questions,weight_skills,weight_experience,weight_education,weight_requirements,published_at,created_by,created_at,updated_at";

export interface JobRow {
  id: string;
  organization_id: string;
  company_id: string;
  department_id: string | null;
  title: string;
  slug: string;
  language: "ar" | "en";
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
  screening_questions: unknown[];
  weight_skills: number;
  weight_experience: number;
  weight_education: number;
  weight_requirements: number;
  published_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type JobErrorCode =
  | "not_found"
  | "conflict"
  | "invalid"
  | "invalid_department"
  | "has_applications"
  | "not_publishable"
  | "forbidden";

export class JobManagerError extends Error {
  constructor(
    readonly code: JobErrorCode,
    message: string,
    readonly details?: string[],
  ) {
    super(message);
    this.name = "JobManagerError";
  }
}

const HTTP_STATUS: Record<JobErrorCode, number> = {
  not_found: 404,
  conflict: 409,
  invalid: 400,
  invalid_department: 400,
  has_applications: 409,
  not_publishable: 422,
  forbidden: 403,
};

export function jobErrorResponse(error: unknown) {
  if (error instanceof JobManagerError) {
    return NextResponse.json(
      { error: error.message, code: error.code, details: error.details },
      { status: HTTP_STATUS[error.code] },
    );
  }
  console.error("Recruitment request failed:", error instanceof Error ? error.message : "unknown");
  return NextResponse.json({ error: "Unable to process the request." }, { status: 500 });
}

const escapeLike = (value: string) => value.replace(/[\\%_]/g, "\\$&");

/** camelCase input -> DB columns (only the keys that were provided). */
function toRow(input: Partial<JobInput>): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  if (input.title !== undefined) row.title = input.title;
  if (input.language !== undefined) row.language = input.language;
  if (input.departmentId !== undefined) row.department_id = input.departmentId;
  if (input.description !== undefined) row.description = input.description;
  if (input.responsibilities !== undefined) row.responsibilities = input.responsibilities;
  if (input.requirements !== undefined) row.requirements = input.requirements;
  if (input.qualifications !== undefined) row.qualifications = input.qualifications;
  if (input.skills !== undefined) row.skills = input.skills;
  if (input.location !== undefined) row.location = input.location;
  if (input.employmentType !== undefined) row.employment_type = input.employmentType;
  if (input.workplaceType !== undefined) row.workplace_type = input.workplaceType;
  if (input.positions !== undefined) row.positions = input.positions;
  if (input.salaryMin !== undefined) row.salary_min = input.salaryMin;
  if (input.salaryMax !== undefined) row.salary_max = input.salaryMax;
  if (input.salaryCurrency !== undefined) row.salary_currency = input.salaryCurrency;
  if (input.expiresAt !== undefined) row.expires_at = input.expiresAt;
  if (input.screeningQuestions !== undefined) row.screening_questions = input.screeningQuestions;
  if (input.weights !== undefined) {
    row.weight_skills = input.weights.skills;
    row.weight_experience = input.weights.experience;
    row.weight_education = input.weights.education;
    row.weight_requirements = input.weights.requirements;
  }
  return row;
}

/**
 * All job operations. EVERY query is scoped by the organizationId that the API took from the
 * authenticated workspace - never from the request body.
 */
export class JobManager {
  constructor(private readonly admin: SupabaseClient) {}

  async list(organizationId: string, filters: { search?: string; status?: string }) {
    let query = this.admin
      .from("recruitment_jobs")
      .select(JOB_COLUMNS)
      .eq("organization_id", organizationId)
      .order("created_at", { ascending: false })
      .limit(200);

    if (filters.status && (JOB_STATUSES as readonly string[]).includes(filters.status)) {
      query = query.eq("status", filters.status);
    }
    const search = (filters.search ?? "").trim().slice(0, 100);
    if (search) query = query.ilike("title", `%${escapeLike(search)}%`);

    const [jobs, counts, org] = await Promise.all([
      query,
      this.admin.rpc("recruitment_job_counts", { p_organization_id: organizationId }),
      this.admin.from("organizations").select("slug").eq("id", organizationId).maybeSingle(),
    ]);
    if (jobs.error || counts.error) {
      throw new Error(jobs.error?.message ?? counts.error?.message ?? "Unable to load jobs.");
    }

    const byJob = new Map(
      ((counts.data ?? []) as { job_id: string; applicants: number | string; shortlisted: number | string }[]).map(
        (row) => [row.job_id, row],
      ),
    );
    const now = Date.now();

    return {
      organizationSlug: (org.data?.slug as string | undefined) ?? null,
      jobs: ((jobs.data ?? []) as unknown as JobRow[]).map((job) => ({
        ...job,
        applicants: Number(byJob.get(job.id)?.applicants ?? 0),
        shortlisted: Number(byJob.get(job.id)?.shortlisted ?? 0),
        is_expired: job.expires_at ? Date.parse(job.expires_at) <= now : false,
      })),
    };
  }

  async get(organizationId: string, id: string): Promise<JobRow> {
    const { data, error } = await this.admin
      .from("recruitment_jobs")
      .select(JOB_COLUMNS)
      .eq("id", id)
      .eq("organization_id", organizationId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new JobManagerError("not_found", "Job not found.");
    return data as unknown as JobRow;
  }

  async create(
    ctx: { organizationId: string; companyId: string; userId: string },
    input: Partial<JobInput> & { title: string },
  ): Promise<JobRow> {
    if (input.departmentId) await this.assertDepartment(ctx.organizationId, input.departmentId);

    // Weights default to the organization's defaults (owner settings), else the platform defaults.
    let weights = input.weights;
    if (!weights) {
      const { data } = await this.admin
        .from("recruitment_settings")
        .select("default_weight_skills,default_weight_experience,default_weight_education,default_weight_requirements")
        .eq("organization_id", ctx.organizationId)
        .maybeSingle();
      weights = data
        ? {
            skills: data.default_weight_skills,
            experience: data.default_weight_experience,
            education: data.default_weight_education,
            requirements: data.default_weight_requirements,
          }
        : DEFAULT_RECRUITMENT_SETTINGS.defaultWeights;
    }

    // Retry on the (rare) slug collision.
    for (let attempt = 0; attempt < 5; attempt++) {
      const { data, error } = await this.admin
        .from("recruitment_jobs")
        .insert({
          ...toRow({ ...input, weights }),
          organization_id: ctx.organizationId,
          company_id: ctx.companyId,
          slug: buildJobSlug(input.title),
          status: "draft",
          created_by: ctx.userId,
        })
        .select(JOB_COLUMNS)
        .single();

      if (!error) return data as unknown as JobRow;
      if (error.code === "23505") continue;
      if (error.code === "23514") throw new JobManagerError("invalid", "Invalid job settings.");
      throw new Error(error.message);
    }
    throw new Error("Unable to generate a unique job link.");
  }

  async update(organizationId: string, id: string, patch: Partial<JobInput>): Promise<JobRow> {
    const current = await this.get(organizationId, id);
    if (patch.departmentId) await this.assertDepartment(organizationId, patch.departmentId);

    const row = toRow(patch);
    if (Object.keys(row).length === 0) return current;

    const { data, error } = await this.admin
      .from("recruitment_jobs")
      .update({ ...row, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("organization_id", organizationId)
      .select(JOB_COLUMNS)
      .maybeSingle();

    if (error) {
      if (error.code === "23514") throw new JobManagerError("invalid", "Invalid job settings (salary range or weights).");
      throw new Error(error.message);
    }
    if (!data) throw new JobManagerError("not_found", "Job not found.");
    return data as unknown as JobRow;
  }

  async setStatus(organizationId: string, id: string, action: JobAction): Promise<JobRow> {
    const rule = STATUS_ACTIONS[action];
    const job = await this.get(organizationId, id);

    if (!rule.from.includes(job.status)) {
      throw new JobManagerError("conflict", `This job cannot be changed from "${job.status}" with "${action}".`);
    }

    if (rule.to === "active") {
      const problems = validateForPublish(job);
      if (problems.length) throw new JobManagerError("not_publishable", problems[0], problems);
    }

    const { data, error } = await this.admin
      .from("recruitment_jobs")
      .update({
        status: rule.to,
        published_at: rule.to === "active" ? (job.published_at ?? new Date().toISOString()) : job.published_at,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("organization_id", organizationId)
      .eq("status", job.status) // optimistic: fails if someone else changed it meanwhile
      .select(JOB_COLUMNS)
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!data) throw new JobManagerError("conflict", "The job was changed by someone else. Refresh and try again.");
    return data as unknown as JobRow;
  }

  /** Only an untouched draft can be deleted. Anything else must be closed so history is kept. */
  async remove(organizationId: string, id: string): Promise<void> {
    const job = await this.get(organizationId, id);
    if (job.status !== "draft") {
      throw new JobManagerError("conflict", "Only draft jobs can be deleted. Close the job instead.");
    }

    const { count, error: countError } = await this.admin
      .from("recruitment_applications")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", organizationId)
      .eq("job_id", id);
    if (countError) throw new Error(countError.message);
    if ((count ?? 0) > 0) {
      throw new JobManagerError("has_applications", "This job has applications. Close it instead of deleting it.");
    }

    const { error } = await this.admin
      .from("recruitment_jobs")
      .delete()
      .eq("id", id)
      .eq("organization_id", organizationId);
    if (error) throw new Error(error.message);
  }

  /** The department must belong to the SAME organization (the FK alone cannot guarantee that). */
  private async assertDepartment(organizationId: string, departmentId: string) {
    const { data, error } = await this.admin
      .from("departments")
      .select("id")
      .eq("id", departmentId)
      .eq("organization_id", organizationId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new JobManagerError("invalid_department", "Department not found.");
  }
}