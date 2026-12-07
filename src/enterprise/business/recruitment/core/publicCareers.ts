import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

import { JOB_COLUMNS, type JobRow } from "./jobManager";
import type { ScreeningQuestion } from "../utils/jobValidation";

const SLUG_RE = /^[a-z0-9-]{1,120}$/;

/**
 * The ONLY way public endpoints read a job: the organization must be active and the job must be
 * "active" and not expired. Anything else looks exactly like "not found".
 */
export async function loadPublicJob(
  admin: SupabaseClient,
  orgSlug: string,
  jobSlug: string,
): Promise<{ job: JobRow; organizationName: string } | null> {
  if (!SLUG_RE.test(orgSlug) || !SLUG_RE.test(jobSlug)) return null;

  const { data: org } = await admin
    .from("organizations")
    .select("id,name,is_active")
    .eq("slug", orgSlug)
    .maybeSingle();
  if (!org || org.is_active !== true) return null;

  const { data } = await admin
    .from("recruitment_jobs")
    .select(JOB_COLUMNS)
    .eq("organization_id", org.id)
    .eq("slug", jobSlug)
    .eq("status", "active")
    .maybeSingle();
  if (!data) return null;

  const job = data as unknown as JobRow;
  if (job.expires_at && Date.parse(job.expires_at) <= Date.now()) return null;

  return { job, organizationName: org.name as string };
}

/** What an applicant may see. No ids, no weights, no AI data, no internal organization data. */
export function toPublicJob(
  job: JobRow,
  organizationName: string,
  linkedinField: "hidden" | "optional" | "required",
) {
  return {
    title: job.title,
    organizationName,
    language: job.language,
    description: job.description,
    responsibilities: job.responsibilities,
    requirements: job.requirements,
    qualifications: job.qualifications,
    skills: job.skills,
    location: job.location,
    employmentType: job.employment_type,
    workplaceType: job.workplace_type,
    expiresAt: job.expires_at,
    linkedinField,
    screeningQuestions: (job.screening_questions as ScreeningQuestion[]).map((q) => ({
      id: q.id,
      type: q.type,
      label: q.label,
      required: q.required,
      options: q.options,
    })),
  };
}