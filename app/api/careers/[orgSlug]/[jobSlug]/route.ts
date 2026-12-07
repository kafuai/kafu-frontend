import "server-only";
import { NextResponse } from "next/server";

import { createSupabaseAdminClient } from "@/lib/supabase-auth/admin";
import { RecruitmentAIService } from "@/src/enterprise/business/recruitment/ai/RecruitmentAIService";
import { loadPublicJob, toPublicJob } from "@/src/enterprise/business/recruitment/core/publicCareers";

type RouteContext = { params: Promise<{ orgSlug: string; jobSlug: string }> };

/** PUBLIC (no login). Returns the job only if it is published, not expired, and the organization is active. */
export async function GET(_request: Request, context: RouteContext) {
  const { orgSlug, jobSlug } = await context.params;
  const admin = createSupabaseAdminClient();

  const found = await loadPublicJob(admin, orgSlug, jobSlug);
  if (!found) return NextResponse.json({ error: "Job not found." }, { status: 404 });

  const settings = await new RecruitmentAIService(admin).loadSettings(found.job.organization_id);

  return NextResponse.json(
    { data: toPublicJob(found.job, found.organizationName, settings.linkedinField) },
    { headers: { "Cache-Control": "no-store" } },
  );
}