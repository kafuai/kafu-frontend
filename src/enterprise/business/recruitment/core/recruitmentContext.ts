import "server-only";
import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-auth/server";
import { createSupabaseAdminClient } from "@/lib/supabase-auth/admin";
import { resolveWorkspaceIdentity } from "@/lib/workspace-identity/tenantResolver";
import { hasPermission } from "@/lib/rbac/authorization";
import { PERMISSIONS, type Permission } from "@/lib/rbac/permissions";

export { isUuid } from "@/src/enterprise/business/attendance/core/attendanceContext";

/**
 * Same pattern as getAttendanceContext, plus the admin client.
 * Recruitment tables deny direct access (RLS without policies), so ALL reads/writes
 * go through `admin` and MUST be scoped by `organizationId` returned here -
 * never by an id coming from the browser.
 */
export async function getRecruitmentContext(permission: Permission) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  let identity;
  try {
    identity = await resolveWorkspaceIdentity(supabase);
  } catch {
    return { error: NextResponse.json({ error: "Workspace not found" }, { status: 403 }) };
  }

  if (!identity?.organizationId || !identity.companyId) {
    return { error: NextResponse.json({ error: "Workspace not found" }, { status: 403 }) };
  }

  if (!hasPermission(identity.role ?? "", permission)) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }

  return {
    admin: createSupabaseAdminClient(),
    user,
    identity,
    organizationId: identity.organizationId as string,
    companyId: identity.companyId as string,
  };
}

/** What the current role may do, so the UI can hide actions (the API still enforces every one). */
export function recruitmentCapabilities(role: string | undefined) {
  const r = role ?? "";
  return {
    review: hasPermission(r, PERMISSIONS.RECRUITMENT_REVIEW),
    cvDownload: hasPermission(r, PERMISSIONS.RECRUITMENT_CV_DOWNLOAD),
    manage: hasPermission(r, PERMISSIONS.RECRUITMENT_MANAGE),
  };
}