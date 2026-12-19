import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AuthorizedInterval } from "./attendanceEvaluator";

/** فترات الاستئذان المعتمدة. المفتاح: `${userId}|${workDate}` */
export async function loadAuthorizedPermissions(
  db: SupabaseClient,
  organizationId: string,
  userIds: string[] | null,
  from: string,
  to: string,
): Promise<Map<string, AuthorizedInterval[]>> {
  const out = new Map<string, AuthorizedInterval[]>();
  if (userIds && userIds.length === 0) return out;

  let q = db.from("employee_requests").select("user_id,request_data")
    .eq("organization_id", organizationId)
    .eq("request_type", "permission")
    .eq("status", "approved")
    .gte("request_data->>permission_date", from)
    .lte("request_data->>permission_date", to);
  if (userIds) q = q.in("user_id", userIds);

  const { data, error } = await q;
  if (error) throw new Error(`Unable to load approved permissions: ${error.message}`);

  for (const r of data ?? []) {
    const d = (r.request_data ?? {}) as { permission_date?: string; start_at?: string; end_at?: string };
    const start = Date.parse(d.start_at ?? "");
    const end = Date.parse(d.end_at ?? "");
    if (!d.permission_date || !Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    const key = `${r.user_id}|${d.permission_date}`;
    const list = out.get(key) ?? [];
    list.push({ start, end });
    out.set(key, list);
  }
  return out;
}