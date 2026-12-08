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

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext) {
  try {
    const ctx = await getRecruitmentContext(PERMISSIONS.RECRUITMENT_VIEW);
    if ("error" in ctx) return ctx.error;
    const { id } = await context.params;
    if (!isUuid(id)) return NextResponse.json({ error: "Invalid ID." }, { status: 400 });

    const data = await new ApplicationManager(ctx.admin).get(ctx.organizationId, id);
    return NextResponse.json({ data, can: recruitmentCapabilities(ctx.identity.role) });
  } catch (error) {
    return jobErrorResponse(error);
  }
}

/** PATCH { status } -> moves the application (only allowed transitions) and logs an event. */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const ctx = await getRecruitmentContext(PERMISSIONS.RECRUITMENT_REVIEW);
    if ("error" in ctx) return ctx.error;
    const { id } = await context.params;
    if (!isUuid(id)) return NextResponse.json({ error: "Invalid ID." }, { status: 400 });

    const body = (await request.json().catch(() => ({}))) as { status?: unknown };
    const data = await new ApplicationManager(ctx.admin).changeStatus(ctx.organizationId, ctx.user.id, id, body.status);
    return NextResponse.json({ data });
  } catch (error) {
    return jobErrorResponse(error);
  }
}