import "server-only";
import { NextResponse } from "next/server";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { approvalErrorResponse, getApprovalContext } from "@/src/enterprise/business/approvals/core/approvalContext";
import { ApprovalError, ApprovalRepository } from "@/src/enterprise/business/approvals";
import { isUuid } from "@/src/enterprise/business/attendance/core/attendanceContext";

type RouteContext = { params: Promise<{ id: string }> };

async function base(request: Request, context: RouteContext) {
  const ctx = await getApprovalContext(PERMISSIONS.APPROVALS_MANAGE);
  if ("error" in ctx) return { error: ctx.error };
  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const userId = body?.userId;
  if (!isUuid(id) || !isUuid(userId)) throw new ApprovalError("INVALID_INPUT", "Invalid input.", 400);

  const dep = await ctx.db.from("departments").select("id,name")
    .eq("id", id).eq("organization_id", ctx.organizationId).maybeSingle();
  if (dep.error) throw new Error(dep.error.message);
  if (!dep.data) throw new ApprovalError("NOT_FOUND", "Department not found.", 404);

  const roles = await new ApprovalRepository(ctx.db).membershipRoles(ctx.organizationId, [userId]);
  if (!roles.has(userId)) throw new ApprovalError("INVALID_USER", "The user is not a member of this company.", 422);

  return { ctx, id, userId: userId as string, name: dep.data.name as string };
}

/** POST { userId } — puts the employee in THIS department (moves him if he was in another one). */
export async function POST(request: Request, context: RouteContext) {
  try {
    const b = await base(request, context);
    if ("error" in b) return b.error;
    const { db, organizationId: org } = b.ctx;

    const up = await db.from("department_members").upsert(
      { organization_id: org, department_id: b.id, user_id: b.userId },
      { onConflict: "department_id,user_id", ignoreDuplicates: true },
    );
    if (up.error) throw new Error(up.error.message);
    const rm = await db.from("department_members").delete()
      .eq("organization_id", org).eq("user_id", b.userId).neq("department_id", b.id);
    if (rm.error) throw new Error(rm.error.message);

    // keep the text column used by payroll/attendance screens in sync (best effort)
    await db.from("payroll_employees").update({ department: b.name })
      .eq("organization_id", org).eq("user_id", b.userId);

    return NextResponse.json({ success: true });
  } catch (e) {
    return approvalErrorResponse(e);
  }
}

/** DELETE { userId } — removes the employee from THIS department. */
export async function DELETE(request: Request, context: RouteContext) {
  try {
    const b = await base(request, context);
    if ("error" in b) return b.error;
    const { db, organizationId: org } = b.ctx;

    const rm = await db.from("department_members").delete()
      .eq("organization_id", org).eq("department_id", b.id).eq("user_id", b.userId);
    if (rm.error) throw new Error(rm.error.message);

    await db.from("payroll_employees").update({ department: null })
      .eq("organization_id", org).eq("user_id", b.userId).eq("department", b.name);

    return NextResponse.json({ success: true });
  } catch (e) {
    return approvalErrorResponse(e);
  }
}