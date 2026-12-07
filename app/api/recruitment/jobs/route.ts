import "server-only";
import { NextResponse } from "next/server";

import { PERMISSIONS } from "@/lib/rbac/permissions";
import { getRecruitmentContext } from "@/src/enterprise/business/recruitment/core/recruitmentContext";
import { JobManager, jobErrorResponse } from "@/src/enterprise/business/recruitment/core/jobManager";
import { validateJobInput } from "@/src/enterprise/business/recruitment/utils/jobValidation";

/** GET ?search=&status=  -> jobs of the caller's organization with applicants / shortlisted counts */
export async function GET(request: Request) {
  try {
    const ctx = await getRecruitmentContext(PERMISSIONS.RECRUITMENT_VIEW);
    if ("error" in ctx) return ctx.error;

    const params = new URL(request.url).searchParams;
    const result = await new JobManager(ctx.admin).list(ctx.organizationId, {
      search: params.get("search") ?? "",
      status: params.get("status") ?? "",
    });
    return NextResponse.json({ data: result.jobs, organizationSlug: result.organizationSlug });
  } catch (error) {
    return jobErrorResponse(error);
  }
}

/** POST -> creates a DRAFT (publishing is a separate, explicit action). */
export async function POST(request: Request) {
  try {
    const ctx = await getRecruitmentContext(PERMISSIONS.RECRUITMENT_MANAGE);
    if ("error" in ctx) return ctx.error;

    const body = await request.json().catch(() => null);
    const parsed = validateJobInput(body, "create");
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.errors[0], errors: parsed.errors }, { status: 400 });
    }

    const job = await new JobManager(ctx.admin).create(
      { organizationId: ctx.organizationId, companyId: ctx.companyId, userId: ctx.user.id },
      { ...parsed.value, title: parsed.value.title as string },
    );
    return NextResponse.json({ data: job }, { status: 201 });
  } catch (error) {
    return jobErrorResponse(error);
  }
}