import "server-only";
import { NextResponse } from "next/server";

import { PERMISSIONS } from "@/lib/rbac/permissions";
import {
  getRecruitmentContext,
  isUuid,
  recruitmentCapabilities,
} from "@/src/enterprise/business/recruitment/core/recruitmentContext";
import { ApplicationManager } from "@/src/enterprise/business/recruitment/core/applicationManager";
import { jobErrorResponse } from "@/src/enterprise/business/recruitment/core/jobManager";

/**
 * GET ?jobId=&status=&band=&from=&to=&search=&sort=date|score&limit=&offset=
 * band: high (80+) | good (60-79) | fair (40-59) | low (<40) | none (not analyzed)
 */
export async function GET(request: Request) {
  try {
    const ctx = await getRecruitmentContext(PERMISSIONS.RECRUITMENT_VIEW);
    if ("error" in ctx) return ctx.error;

    const p = new URL(request.url).searchParams;
    const jobId = p.get("jobId");
    if (jobId && !isUuid(jobId)) return NextResponse.json({ error: "Invalid job." }, { status: 400 });

    const result = await new ApplicationManager(ctx.admin).list(ctx.organizationId, {
      jobId: jobId ?? undefined,
      status: p.get("status") ?? undefined,
      band: p.get("band") ?? undefined,
      from: p.get("from") ?? undefined,
      to: p.get("to") ?? undefined,
      search: p.get("search") ?? undefined,
      sort: p.get("sort") ?? undefined,
      limit: Number(p.get("limit") ?? 25),
      offset: Number(p.get("offset") ?? 0),
    });

    return NextResponse.json({
      data: result.items,
      total: result.total,
      can: recruitmentCapabilities(ctx.identity.role),
    });
  } catch (error) {
    return jobErrorResponse(error);
  }
}