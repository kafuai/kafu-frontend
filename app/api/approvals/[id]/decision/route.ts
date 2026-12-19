import "server-only";
import { NextResponse } from "next/server";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { approvalErrorResponse, getApprovalContext } from "@/src/enterprise/business/approvals/core/approvalContext";
import { createApprovalEngine } from "@/src/enterprise/business/approvals";
import { isUuid } from "@/src/enterprise/business/attendance/core/attendanceContext";
import { LeaveValidationError } from "@/src/enterprise/business/leave";
import { parseDeductionChoice, saveDeductionChoice } from "@/src/enterprise/business/permissions/permissionManager";

type RouteContext = { params: Promise<{ id: string }> };

/** POST { decision: "approved" | "rejected", note?, deduction? } — approver identity comes from the session only. */
export async function POST(request: Request, context: RouteContext) {
  try {
    const ctx = await getApprovalContext(PERMISSIONS.APPROVALS_VIEW);
    if ("error" in ctx) return ctx.error;
    const { id } = await context.params;
    if (!isUuid(id)) return NextResponse.json({ error: "Invalid ID." }, { status: 400 });

    const body = await request.json().catch(() => ({}));
    if (body?.decision !== "approved" && body?.decision !== "rejected") {
      return NextResponse.json({ error: "Invalid decision." }, { status: 400 });
    }

    const engine = createApprovalEngine(ctx.db);

    // طلب الاستئذان: قرار الخصم يُحفظ من المراجع الحالي فقط، ولا يُنفَّذ إلا عند الموافقة النهائية
    if (body.decision === "approved") {
      const inst = await engine.repository.getInstance(ctx.organizationId, id);
      if (inst?.subject_type === "permission") {
        const choice = parseDeductionChoice(body?.deduction);
        if (!choice) return NextResponse.json({ error: "A deduction decision is required." }, { status: 400 });
        if (inst.status === "pending" && inst.requester_id !== ctx.userId && inst.current_approver_ids.includes(ctx.userId)) {
          await saveDeductionChoice(ctx.db, ctx.organizationId, inst.request_id, choice, ctx.userId);
        }
      }
    }

    const result = await engine.decide({
      organizationId: ctx.organizationId, instanceId: id, actorId: ctx.userId,
      decision: body.decision, note: typeof body.note === "string" ? body.note : null,
    });
    // 202 = decision saved, but applying the business effect failed (HR can retry).
    return NextResponse.json(
      { data: { id: result.instance.id, status: result.instance.status, currentStep: result.instance.current_step_order, effectStatus: result.effectStatus } },
      { status: result.effectStatus === "failed" ? 202 : 200 },
    );
  } catch (e) {
    if (e instanceof LeaveValidationError) return NextResponse.json({ error: e.message }, { status: 400 });
    return approvalErrorResponse(e);
  }
}