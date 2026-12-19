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

type RouteContext = { params: Promise<{ id: string; noteId: string }> };

/** PATCH { body } -> only the note's author can edit it. */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const ctx = await getRecruitmentContext(PERMISSIONS.RECRUITMENT_REVIEW);
    if ("error" in ctx) return ctx.error;
    const { id, noteId } = await context.params;
    if (!isUuid(id) || !isUuid(noteId)) return NextResponse.json({ error: "Invalid ID." }, { status: 400 });

    const payload = (await request.json().catch(() => ({}))) as { body?: unknown };
    await new ApplicationManager(ctx.admin).updateNote(ctx.organizationId, id, noteId, ctx.user.id, payload.body);
    return NextResponse.json({ success: true });
  } catch (error) {
    return jobErrorResponse(error);
  }
}

/** DELETE -> the author, or anyone with the manage permission. */
export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const ctx = await getRecruitmentContext(PERMISSIONS.RECRUITMENT_REVIEW);
    if ("error" in ctx) return ctx.error;
    const { id, noteId } = await context.params;
    if (!isUuid(id) || !isUuid(noteId)) return NextResponse.json({ error: "Invalid ID." }, { status: 400 });

    await new ApplicationManager(ctx.admin).deleteNote(
      ctx.organizationId, id, noteId, ctx.user.id, recruitmentCapabilities(ctx.identity.role).manage,
    );
    return NextResponse.json({ success: true });
  } catch (error) {
    return jobErrorResponse(error);
  }
}