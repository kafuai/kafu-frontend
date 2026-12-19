import "server-only";
import { NextResponse } from "next/server";

import { PERMISSIONS } from "@/lib/rbac/permissions";
import { getRecruitmentContext, isUuid } from "@/src/enterprise/business/recruitment/core/recruitmentContext";
import { jobErrorResponse } from "@/src/enterprise/business/recruitment/core/jobManager";
import { RecruitmentAIService } from "@/src/enterprise/business/recruitment/ai/RecruitmentAIService";

export const maxDuration = 60;

const MAX_BATCH = 10; // keeps one request inside the function time limit

/** POST { applicationIds: string[] (max 10), force? } -> { data: { [id]: outcome } } */
export async function POST(request: Request) {
  try {
    const ctx = await getRecruitmentContext(PERMISSIONS.RECRUITMENT_MANAGE);
    if ("error" in ctx) return ctx.error;

    const body = (await request.json().catch(() => ({}))) as { applicationIds?: unknown; force?: unknown };
    const ids = Array.isArray(body.applicationIds) ? body.applicationIds.filter(isUuid) : [];
    if (ids.length === 0 || ids.length > MAX_BATCH) {
      return NextResponse.json({ error: `Select 1 to ${MAX_BATCH} applications.` }, { status: 400 });
    }

    const data = await new RecruitmentAIService(ctx.admin).analyzeMany({
      organizationId: ctx.organizationId,
      applicationIds: ids,
      force: body.force === true,
    });
    return NextResponse.json({ data });
  } catch (error) {
    return jobErrorResponse(error);
  }
}