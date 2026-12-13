import "server-only";

import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-auth/server";
import { createSupabaseAdminClient } from "@/lib/supabase-auth/admin";
import { resolveWorkspaceIdentity } from "@/lib/workspace-identity/tenantResolver";
import { hasPermission } from "@/lib/rbac/authorization";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { LeaveValidationError } from "@/src/enterprise/business/leave";
import { createApprovalEngine } from "@/src/enterprise/business/approvals";
import { PermissionManager } from "@/src/enterprise/business/permissions/permissionManager";

/** POST { date, startTime, endTime, reason, locale } — الموظف نفسه فقط (من الجلسة). */
export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const identity = await resolveWorkspaceIdentity(supabase);

    if (!hasPermission(identity.role ?? "", PERMISSIONS.EMPLOYEE_EXPERINCE_USE)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json().catch(() => null);
    const lang: "ar" | "en" = body?.locale === "ar" ? "ar" : "en";

    const permission = await new PermissionManager(supabase).request({
      employeeId: identity.userId,
      organizationId: identity.organizationId,
      companyId: identity.companyId,
      kind: typeof body?.kind === "string" ? (body.kind as "during_shift" | "late_arrival" | "early_leave") : "during_shift",
      date: typeof body?.date === "string" ? body.date : "",
      startTime: typeof body?.startTime === "string" ? body.startTime : "",
      endTime: typeof body?.endTime === "string" ? body.endTime : "",
      reason: typeof body?.reason === "string" ? body.reason : "",
      lang,
    });

    // نفس منطق الإجازات: يبدأ الـ workflow الفعّال إن وجد، وإلا يبقى للاعتماد المباشر من HR
    try {
      await createApprovalEngine(createSupabaseAdminClient()).start(
        identity.organizationId, "permission", permission.id,
      );
    } catch (approvalError) {
      console.error("Approval workflow could not start for permission:", permission.id, approvalError);
    }

    return NextResponse.json(
      {
        data: {
          requestId: permission.id,
          status: "pending",
          message:
            lang === "en"
              ? "Your permission request has been received and is now pending approval."
              : "تم استلام طلب الاستئذان وهو الآن بانتظار الموافقة.",
        },
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof LeaveValidationError) {
      return NextResponse.json({ error: error.message, errors: error.errors }, { status: 400 });
    }
    console.error("Permission request failed:", error);
    return NextResponse.json({ error: "Unable to submit the permission request." }, { status: 500 });
  }
}