import "server-only";
import { NextResponse } from "next/server";

import { PERMISSIONS } from "@/lib/rbac/permissions";
import { getRecruitmentContext, isUuid } from "@/src/enterprise/business/recruitment/core/recruitmentContext";
import { ApplicationManager } from "@/src/enterprise/business/recruitment/core/applicationManager";
import { jobErrorResponse } from "@/src/enterprise/business/recruitment/core/jobManager";
import { RecruitmentAIService } from "@/src/enterprise/business/recruitment/ai/RecruitmentAIService";

export const maxDuration = 60;

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST { force?: boolean } -> runs the AI analysis now (counts against the organization's monthly quota).
 * Without `force` an already analyzed application is left alone; with `force`, unchanged inputs are
 * answered from the cache at no cost.
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const ctx = await getRecruitmentContext(PERMISSIONS.RECRUITMENT_MANAGE);
    if ("error" in ctx) return ctx.error;
    const { id } = await context.params;
    if (!isUuid(id)) return NextResponse.json({ error: "Invalid ID." }, { status: 400 });

    const body = (await request.json().catch(() => ({}))) as { force?: unknown };
    const result = await new RecruitmentAIService(ctx.admin).analyzeApplication({
      organizationId: ctx.organizationId,
      applicationId: id,
      force: body.force === true,
    });

    await new ApplicationManager(ctx.admin).logEvent(
      ctx.organizationId, ctx.companyId, id, ctx.user.id, "ai_analysis", undefined, undefined, { outcome: result.outcome },
    );
    return NextResponse.json({ data: result });
  } catch (error) {
    return jobErrorResponse(error);
  }
}