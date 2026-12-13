import "server-only";

import { NextResponse } from "next/server";

import { createSupabaseServerClient } from "@/lib/supabase-auth/server";
import { createSupabaseAdminClient } from "@/lib/supabase-auth/admin";
import { resolveWorkspaceIdentity } from "@/lib/workspace-identity/tenantResolver";
import { LeaveManager } from "@/src/enterprise/business/leave";
import { hasPermission } from "@/lib/rbac/authorization";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { ApprovalRepository } from "@/src/enterprise/business/approvals";
import { rejectPermissionRequest } from "@/src/enterprise/business/permissions/permissionManager";

/** Direct (legacy) rejection: ONLY for leave/permission requests that have no approval workflow instance. */
export async function POST(request: Request) {
  try {
    const url = new URL(request.url);
    const parts = url.pathname.split("/").filter(Boolean);
    const rejectIndex = parts.lastIndexOf("reject");
    const id = rejectIndex > 0 ? parts[rejectIndex - 1] : "";

    if (!id) {
      return NextResponse.json({ error: "A request ID is required." }, { status: 400 });
    }

    const body = await request.json().catch(() => ({}));
    const reason = typeof body.reason === "string" ? body.reason.trim() : undefined;

    const supabase = await createSupabaseServerClient();
    const identity = await resolveWorkspaceIdentity(supabase);

    if (!hasPermission(identity.role ?? "", PERMISSIONS.APPROVALS_MANAGE)) {
      return NextResponse.json(
        { error: "You do not have permission to reject requests." },
        { status: 403 },
      );
    }

    const admin = createSupabaseAdminClient();

    const { data: row, error: rowError } = await admin
      .from("employee_requests")
      .select("user_id,status,request_type")
      .eq("id", id)
      .eq("organization_id", identity.organizationId)
      .in("request_type", ["leave", "permission"])
      .maybeSingle();

    if (rowError) throw new Error(rowError.message);
    if (!row) {
      return NextResponse.json({ error: "Request not found." }, { status: 404 });
    }
    const subject = row.request_type === "permission" ? "permission" : "leave";

    const managed = await new ApprovalRepository(admin).getInstanceBySubject(
      identity.organizationId,
      subject,
      id,
    );
    if (managed) {
      return NextResponse.json(
        { error: "This request is managed by an approval workflow.", code: "MANAGED_BY_WORKFLOW" },
        { status: 409 },
      );
    }

    if (row.user_id === identity.userId) {
      return NextResponse.json({ error: "You cannot decide on your own request." }, { status: 403 });
    }
    if (row.status !== "pending") {
      return NextResponse.json({ error: "This request was already processed." }, { status: 409 });
    }

    if (subject === "permission") {
      await rejectPermissionRequest(admin, identity.organizationId, id, identity.userId, reason ?? null);
      return NextResponse.json({
        data: { type: "permission_rejection", message: "The permission request has been rejected.", status: "rejected", requestId: id },
      });
    }

    const leaveManager = new LeaveManager(supabase);
    const leave = await leaveManager.reject(id, identity.organizationId, reason);

    return NextResponse.json({
      data: {
        type: "leave_rejection",
        message: "The leave request has been rejected.",
        status: leave.status,
        leaveRequestId: leave.id,
      },
      action: { id: "reject-leave-request", status: "completed" },
    });
  } catch (error) {
    console.error("Employee Experience rejection failed:", error);

    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Rejection failed." },
      { status: 500 },
    );
  }
}