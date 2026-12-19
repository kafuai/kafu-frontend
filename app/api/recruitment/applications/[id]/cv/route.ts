import "server-only";
import { NextResponse } from "next/server";

import { PERMISSIONS } from "@/lib/rbac/permissions";
import { getRecruitmentContext, isUuid } from "@/src/enterprise/business/recruitment/core/recruitmentContext";
import { ApplicationManager } from "@/src/enterprise/business/recruitment/core/applicationManager";
import { jobErrorResponse } from "@/src/enterprise/business/recruitment/core/jobManager";

type RouteContext = { params: Promise<{ id: string }> };

/** GET -> { url }: a 60-second signed link. Requires the CV download permission; the download is logged. */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const ctx = await getRecruitmentContext(PERMISSIONS.RECRUITMENT_CV_DOWNLOAD);
    if ("error" in ctx) return ctx.error;
    const { id } = await context.params;
    if (!isUuid(id)) return NextResponse.json({ error: "Invalid ID." }, { status: 400 });

    const data = await new ApplicationManager(ctx.admin).cvLink(ctx.organizationId, ctx.user.id, id);
    return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return jobErrorResponse(error);
  }
}