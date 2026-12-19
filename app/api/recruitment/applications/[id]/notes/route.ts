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

/** Internal HR notes. Never exposed by any public API. */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const ctx = await getRecruitmentContext(PERMISSIONS.RECRUITMENT_VIEW);
    if ("error" in ctx) return ctx.error;
    const { id } = await context.params;
    if (!isUuid(id)) return NextResponse.json({ error: "Invalid ID." }, { status: 400 });

    const data = await new ApplicationManager(ctx.admin).listNotes(ctx.organizationId, id, {
      userId: ctx.user.id,
      canManage: recruitmentCapabilities(ctx.identity.role).manage,
    });
    return NextResponse.json({ data });
  } catch (error) {
    return jobErrorResponse(error);
  }
}

/** POST { body } */
export async function POST(request: Request, context: RouteContext) {
  try {
    const ctx = await getRecruitmentContext(PERMISSIONS.RECRUITMENT_REVIEW);
    if ("error" in ctx) return ctx.error;
    const { id } = await context.params;
    if (!isUuid(id)) return NextResponse.json({ error: "Invalid ID." }, { status: 400 });

    const payload = (await request.json().catch(() => ({}))) as { body?: unknown };
    const data = await new ApplicationManager(ctx.admin).addNote(ctx.organizationId, id, ctx.user.id, payload.body);
    return NextResponse.json({ data }, { status: 201 });
  } catch (error) {
    return jobErrorResponse(error);
  }
}