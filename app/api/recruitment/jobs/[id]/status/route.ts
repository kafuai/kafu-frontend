import "server-only";
import { NextResponse } from "next/server";

import { PERMISSIONS } from "@/lib/rbac/permissions";
import { getRecruitmentContext, isUuid } from "@/src/enterprise/business/recruitment/core/recruitmentContext";
import { JobManager, jobErrorResponse } from "@/src/enterprise/business/recruitment/core/jobManager";
import { isJobAction } from "@/src/enterprise/business/recruitment/utils/jobValidation";

type RouteContext = { params: Promise<{ id: string }> };

/** POST { action: "publish" | "activate" | "pause" | "close" } */
export async function POST(request: Request, context: RouteContext) {
  try {
    const ctx = await getRecruitmentContext(PERMISSIONS.RECRUITMENT_MANAGE);
    if ("error" in ctx) return ctx.error;
    const { id } = await context.params;
    if (!isUuid(id)) return NextResponse.json({ error: "Invalid ID." }, { status: 400 });

    const body = (await request.json().catch(() => ({}))) as { action?: unknown };
    if (!isJobAction(body.action)) return NextResponse.json({ error: "Invalid action." }, { status: 400 });

    return NextResponse.json({
      data: await new JobManager(ctx.admin).setStatus(ctx.organizationId, id, body.action),
    });
  } catch (error) {
    return jobErrorResponse(error);
  }
}