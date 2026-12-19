import "server-only";
import { NextResponse } from "next/server";

import { PERMISSIONS } from "@/lib/rbac/permissions";
import { getRecruitmentContext } from "@/src/enterprise/business/recruitment/core/recruitmentContext";
import { JobManager, jobErrorResponse } from "@/src/enterprise/business/recruitment/core/jobManager";
import { RecruitmentAIService } from "@/src/enterprise/business/recruitment/ai/RecruitmentAIService";

/** GET -> statistics computed in SQL (not in the browser), plus the 5 most recent jobs and AI quota usage. */
export async function GET() {
  try {
    const ctx = await getRecruitmentContext(PERMISSIONS.RECRUITMENT_VIEW);
    if ("error" in ctx) return ctx.error;

    const [stats, jobs, quota] = await Promise.all([
      ctx.admin.rpc("recruitment_dashboard", { p_organization_id: ctx.organizationId }),
      new JobManager(ctx.admin).list(ctx.organizationId, {}),
      new RecruitmentAIService(ctx.admin).getQuotaStatus(ctx.organizationId),
    ]);
    if (stats.error) throw new Error(stats.error.message);

    const s = (stats.data ?? {}) as Record<string, unknown>;
    return NextResponse.json({
      data: {
        stats: {
          active_jobs: Number(s.active_jobs ?? 0),
          total_applications: Number(s.total_applications ?? 0),
          new_applications: Number(s.new_applications ?? 0),
          shortlisted: Number(s.shortlisted ?? 0),
          last_7_days: Number(s.last_7_days ?? 0),
        },
        byStatus: (s.by_status ?? {}) as Record<string, number>,
        matchDistribution: (s.match_distribution ?? {}) as Record<string, number>,
        recentJobs: jobs.jobs.slice(0, 5),
        quota,
      },
    });
  } catch (error) {
    return jobErrorResponse(error);
  }
}