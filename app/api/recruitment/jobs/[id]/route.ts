import "server-only";
import { NextResponse } from "next/server";

import { PERMISSIONS } from "@/lib/rbac/permissions";
import { getRecruitmentContext, isUuid } from "@/src/enterprise/business/recruitment/core/recruitmentContext";
import { JobManager, jobErrorResponse } from "@/src/enterprise/business/recruitment/core/jobManager";
import { validateJobInput } from "@/src/enterprise/business/recruitment/utils/jobValidation";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext) {
  try {
    const ctx = await getRecruitmentContext(PERMISSIONS.RECRUITMENT_VIEW);
    if ("error" in ctx) return ctx.error;
    const { id } = await context.params;
    if (!isUuid(id)) return NextResponse.json({ error: "Invalid ID." }, { status: 400 });

    return NextResponse.json({ data: await new JobManager(ctx.admin).get(ctx.organizationId, id) });
  } catch (error) {
    return jobErrorResponse(error);
  }
}

/** PATCH -> partial update (only the fields sent). Status is NOT changed here. */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const ctx = await getRecruitmentContext(PERMISSIONS.RECRUITMENT_MANAGE);
    if ("error" in ctx) return ctx.error;
    const { id } = await context.params;
    if (!isUuid(id)) return NextResponse.json({ error: "Invalid ID." }, { status: 400 });

    const body = await request.json().catch(() => null);
    const parsed = validateJobInput(body, "update");
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.errors[0], errors: parsed.errors }, { status: 400 });
    }

    return NextResponse.json({
      data: await new JobManager(ctx.admin).update(ctx.organizationId, id, parsed.value),
    });
  } catch (error) {
    return jobErrorResponse(error);
  }
}

/** DELETE -> only an untouched draft with no applications. Otherwise close the job. */
export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const ctx = await getRecruitmentContext(PERMISSIONS.RECRUITMENT_MANAGE);
    if ("error" in ctx) return ctx.error;
    const { id } = await context.params;
    if (!isUuid(id)) return NextResponse.json({ error: "Invalid ID." }, { status: 400 });

    await new JobManager(ctx.admin).remove(ctx.organizationId, id);
    return NextResponse.json({ success: true });
  } catch (error) {
    return jobErrorResponse(error);
  }
}