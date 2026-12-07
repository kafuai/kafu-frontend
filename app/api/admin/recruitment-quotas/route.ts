import "server-only";

import { NextResponse } from "next/server";

import { createSupabaseServerClient } from "@/lib/supabase-auth/server";
import { createSupabaseAdminClient } from "@/lib/supabase-auth/admin";
import { requirePlatformAdmin } from "@/lib/admin/platformAdmin";
import { isUuid } from "@/src/enterprise/business/attendance/core/attendanceContext";

const MAX_LIMIT = 100_000;

type OverviewRow = {
  org_id: string;
  monthly_limit: number;
  used_count: number;
  period: string;
  is_custom: boolean;
};

/** GET -> every organization with its monthly CV-analysis limit and current-month usage. */
export async function GET() {
  const session = await createSupabaseServerClient();
  const access = await requirePlatformAdmin(session);
  if ("response" in access) return access.response;

  const admin = createSupabaseAdminClient();

  const [orgs, overview] = await Promise.all([
    admin.from("organizations").select("id,name,slug,is_active").order("name"),
    admin.rpc("recruitment_ai_quota_overview", { p_organization_id: null }),
  ]);

  if (orgs.error || overview.error) {
    console.error("Recruitment quotas load failed:", orgs.error ?? overview.error);
    return NextResponse.json({ error: "Unable to load quotas." }, { status: 500 });
  }

  const rows = (overview.data ?? []) as OverviewRow[];
  const byOrg = new Map(rows.map((r) => [r.org_id, r]));

  return NextResponse.json({
    period: rows[0]?.period ?? null,
    data: (orgs.data ?? []).map((org) => {
      const q = byOrg.get(org.id);
      return {
        id: org.id,
        name: org.name,
        slug: org.slug,
        is_active: org.is_active,
        monthly_limit: q?.monthly_limit ?? 0,
        used: q?.used_count ?? 0,
        is_custom: q?.is_custom ?? false,
      };
    }),
  });
}

/**
 * PATCH { organizationId, monthlyLimit }          -> set the monthly limit (raise or lower it)
 * PATCH { organizationId, action: "reset_usage" } -> zero the current counter
 * The counter restarts by itself at the start of every month (Asia/Riyadh).
 * Only the platform admin can call this; owners can never change their own limit.
 */
export async function PATCH(request: Request) {
  const session = await createSupabaseServerClient();
  const access = await requirePlatformAdmin(session);
  if ("response" in access) return access.response;

  let body: { organizationId?: unknown; monthlyLimit?: unknown; action?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!isUuid(body.organizationId)) {
    return NextResponse.json({ error: "Invalid organization." }, { status: 400 });
  }
  const organizationId = body.organizationId;
  const admin = createSupabaseAdminClient();

  const { data: org } = await admin
    .from("organizations")
    .select("id")
    .eq("id", organizationId)
    .maybeSingle();
  if (!org) return NextResponse.json({ error: "Organization not found." }, { status: 404 });

  if (body.action === "reset_usage") {
    const { error } = await admin
      .from("recruitment_settings")
      .update({ ai_used: 0, quota_updated_by: access.user.id, quota_updated_at: new Date().toISOString() })
      .eq("organization_id", organizationId);
    if (error) return failure(error);
  } else {
    const limit = body.monthlyLimit;
    if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 0 || limit > MAX_LIMIT) {
      return NextResponse.json(
        { error: `monthlyLimit must be a whole number from 0 to ${MAX_LIMIT}.` },
        { status: 400 },
      );
    }
    const { error } = await admin.from("recruitment_settings").upsert(
      {
        organization_id: organizationId,
        monthly_ai_limit: limit,
        quota_updated_by: access.user.id,
        quota_updated_at: new Date().toISOString(),
      },
      { onConflict: "organization_id" },
    );
    if (error) return failure(error);
  }

  const { data } = await admin
    .rpc("recruitment_ai_quota_overview", { p_organization_id: organizationId })
    .maybeSingle<OverviewRow>();

  return NextResponse.json({
    data: {
      id: organizationId,
      monthly_limit: data?.monthly_limit ?? 0,
      used: data?.used_count ?? 0,
      is_custom: data?.is_custom ?? false,
    },
  });
}

function failure(error: { message: string }) {
  console.error("Recruitment quota update failed:", error.message);
  return NextResponse.json({ error: "Unable to update the quota." }, { status: 500 });
}