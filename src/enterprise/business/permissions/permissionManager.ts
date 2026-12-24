import type { SupabaseClient } from "@supabase/supabase-js";
import { LeaveValidationError } from "@/src/enterprise/business/leave";
import { PolicyManager } from "@/src/enterprise/business/policies/policyManager";
import { WAGE_DAYS_PER_MONTH } from "@/src/enterprise/business/payroll/payrollCalculator";
import { addDays, dateKeyInTz, isDateKey, zonedTimeToUtc } from "@/src/enterprise/business/attendance/utils/time";
import { DEFAULT_TZ } from "@/src/enterprise/business/attendance/utils/schedule";

export type PermissionDeductionType = "none" | "half_day" | "full_day" | "hours";
export type PermissionKind = "during_shift" | "late_arrival" | "early_leave";
export interface PermissionDeductionChoice { type: PermissionDeductionType; hours?: number }

export interface AppliedPermissionDeduction {
  type: PermissionDeductionType;
  hours: number | null;
  requested_days: number;
  leave_days: number;
  leave_year: number;
  salary_days: number;
  salary_amount: number;
  proposal_id: string | null;
  applied_at: string;
  applied_by: string;
  already_applied?: boolean;
}

export interface PermissionRequest {
  kind: PermissionKind;
  id: string;
  employeeId: string;
  organizationId: string;
  status: string;
  reason: string;
  createdAt: number;
  reviewedBy: string | null;
  reviewedAt: number | null;
  permissionDate: string;
  startTime: string;
  endTime: string;
  scheduledMinutes: number;
  deductionChoice: PermissionDeductionChoice | null;
  deduction: AppliedPermissionDeduction | null;
}

export interface PermissionView {
  kind: PermissionKind;
  permissionDate: string;
  startTime: string;
  endTime: string;
  scheduledMinutes: number;
  deductionChoice: PermissionDeductionChoice | null;
  deduction: AppliedPermissionDeduction | null;
}

export const toPermissionView = (p: PermissionRequest): PermissionView => ({
  kind: p.kind,
  permissionDate: p.permissionDate,
  startTime: p.startTime,
  endTime: p.endTime,
  scheduledMinutes: p.scheduledMinutes,
  deductionChoice: p.deductionChoice,
  deduction: p.deduction,
});

export interface CreatePermissionInput {
  employeeId: string;
  organizationId: string;
  companyId: string;
  date: string;      
  kind?: PermissionKind;
  startTime: string;
  endTime: string; 
  reason: string;
  lang?: "ar" | "en";
  dryRun?: boolean; // validate only, nothing is saved
}

type Row = {
  id: string; user_id: string; organization_id: string; status: string;
  description: string | null; created_at: string;
  reviewed_by: string | null; reviewed_at: string | null;
  request_data: Record<string, any> | null;
  response_data: Record<string, any> | null;
};

const COLS =
  "id,user_id,organization_id,company_id,status,description,request_data,response_data,created_at,reviewed_by,reviewed_at";
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const round2 = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100;

const MSG = {
  date: { en: "Invalid permission date.", ar: "تاريخ الاستئذان غير صحيح." },
  time: { en: "Enter valid leave and return times.", ar: "أدخل وقت خروج ووقت عودة صحيحين." },
  reason: { en: "A reason is required (3–1000 characters).", ar: "السبب مطلوب (من 3 إلى 1000 حرف)." },
  range: { en: "The permission date must be from today up to 60 days ahead.", ar: "يجب أن يكون تاريخ الاستئذان من اليوم وحتى 60 يومًا قادمة." },
  noShift: { en: "You have no scheduled shift on this date.", ar: "لا توجد وردية مجدولة لك في هذا التاريخ." },
  order: { en: "The return time must be after the leave time.", ar: "يجب أن يكون وقت العودة بعد وقت الخروج." },
  window: { en: "The permission must be within your shift hours.", ar: "يجب أن يكون الاستئذان ضمن ساعات ورديتك." },
  whole: { en: "The permission covers the whole shift. Submit a leave request instead.", ar: "الاستئذان يغطي الوردية كاملة. قدّم طلب إجازة بدلًا منه." },
  past: { en: "The permission time has already passed.", ar: "وقت الاستئذان انتهى بالفعل." },
  dup: { en: "You already have a permission request for this date.", ar: "لديك طلب استئذان لهذا التاريخ بالفعل." },
} as const;

/* ----------------------------- deduction helpers ----------------------------- */

export function parseDeductionChoice(raw: unknown): PermissionDeductionChoice | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { type?: unknown; hours?: unknown };
  if (r.type === "none" || r.type === "half_day" || r.type === "full_day") return { type: r.type };
  if (r.type === "hours") {
    const h = Number(r.hours);
    if (Number.isFinite(h) && h > 0 && h <= 24 && Math.abs(h * 100 - Math.round(h * 100)) < 1e-9) {
      return { type: "hours", hours: h };
    }
  }
  return null;
}

/** مقدار الخصم بالأيام (0..1). الساعات تتحول لأيام حسب دقائق وردية الموظف الفعلية. */
export function deductionDays(choice: PermissionDeductionChoice, scheduledMinutes: number): number {
  if (choice.type === "none") return 0;
  if (choice.type === "half_day") return 0.5;
  if (choice.type === "full_day") return 1;
  if (!(scheduledMinutes > 0)) throw new LeaveValidationError(["Shift length is unknown for this request."]);
  const days = round2(((choice.hours ?? 0) * 60) / scheduledMinutes);
  if (days <= 0 || days > 1) {
    throw new LeaveValidationError(["The deducted hours must be within the employee's scheduled workday."]);
  }
  return days;
}

const mapRow = (row: Row): PermissionRequest => {
  const rd = row.request_data ?? {};
  return {
    id: row.id,
    employeeId: row.user_id,
    organizationId: row.organization_id,
    status: row.status,
    reason: row.description ?? String(rd.reason ?? ""),
    createdAt: new Date(row.created_at).getTime(),
    reviewedBy: row.reviewed_by,
    reviewedAt: row.reviewed_at ? new Date(row.reviewed_at).getTime() : null,
    permissionDate: String(rd.permission_date ?? ""),
    kind: (rd.kind === "late_arrival" || rd.kind === "early_leave" ? rd.kind : "during_shift") as PermissionKind,
    startTime: String(rd.start_time ?? ""),
    endTime: String(rd.end_time ?? ""),
    scheduledMinutes: Number(rd.scheduled_minutes ?? 0),
    deductionChoice: parseDeductionChoice(row.response_data?.deduction_choice),
    deduction: (row.response_data?.deduction as AppliedPermissionDeduction | undefined) ?? null,
  };
};

/* --------------------------------- manager --------------------------------- */

export class PermissionManager {
  constructor(private readonly supabase: SupabaseClient) {}

    async request(input: CreatePermissionInput): Promise<PermissionRequest> {
    const lang = input.lang ?? "en";
    const err = (k: keyof typeof MSG) => new LeaveValidationError([MSG[k][lang]]);

    const kind: PermissionKind =
      input.kind === "late_arrival" || input.kind === "early_leave" ? input.kind : "during_shift";

    if (!isDateKey(input.date)) throw err("date");
    if (
      (kind !== "late_arrival" && !HHMM.test(input.startTime)) ||
      (kind !== "early_leave" && !HHMM.test(input.endTime))
    ) throw err("time");
    const reason = input.reason.trim();
    if (reason.length < 3 || reason.length > 1000) throw err("reason");

    const today = dateKeyInTz(Date.now(), DEFAULT_TZ);
    if (input.date < today || input.date > addDays(today, 60)) throw err("range");

    const { loadScheduleForDate } = await import("@/src/enterprise/business/attendance/core/shiftResolver");
    const cand = await loadScheduleForDate(this.supabase, input.organizationId, input.employeeId, input.date);
    if (!cand) throw err("noShift");
    const s = cand.schedule;

    // حضور متأخر: الفترة من بداية الوردية. انصراف مبكر: الفترة حتى نهاية الوردية.
    const startTime = kind === "late_arrival" ? String(cand.shift.start_time).slice(0, 5) : input.startTime;
    const endTime = kind === "early_leave" ? String(cand.shift.end_time).slice(0, 5) : input.endTime;

    const toUtc = (t: string) => {
      let ms = zonedTimeToUtc(input.date, t, s.timezone);
      if (ms < s.start && cand.shift.crosses_midnight) ms = zonedTimeToUtc(addDays(input.date, 1), t, s.timezone);
      return ms;
    };
    const startAt = kind === "late_arrival" ? s.start : toUtc(startTime);
    const endAt = kind === "early_leave" ? s.end : toUtc(endTime);

    if (endAt <= startAt) throw err("order");
    if (startAt < s.start || endAt > s.end) throw err("window");
    if (endAt - startAt >= s.end - s.start) throw err("whole");
    if (endAt <= Date.now()) throw err("past");

    const { data: dup, error: dupError } = await this.supabase
      .from("employee_requests").select("id")
      .eq("organization_id", input.organizationId).eq("user_id", input.employeeId)
      .eq("request_type", "permission").in("status", ["pending", "approved"])
      .eq("request_data->>permission_date", input.date).limit(1);
    if (dupError) throw new Error(`Unable to verify permission requests: ${dupError.message}`);
    if (dup?.length) throw err("dup");
    if (input.dryRun) {
      return mapRow({
        id: "", user_id: input.employeeId, organization_id: input.organizationId,
        status: "pending", description: reason, created_at: new Date().toISOString(),
        reviewed_by: null, reviewed_at: null, response_data: null,
        request_data: {
          kind, permission_date: input.date, start_time: startTime, end_time: endTime,
          scheduled_minutes: s.scheduledMinutes,
        },
      });
    }

    const iso = (ms: number) => new Date(ms).toISOString();
    const { data, error } = await this.supabase
      .from("employee_requests")
      .insert({
        user_id: input.employeeId,
        organization_id: input.organizationId,
        company_id: input.companyId,
        request_type: "permission",
        status: "pending",
        title: "Permission request",
        description: reason,
        request_data: {
          kind,
          permission_date: input.date,
          start_time: startTime,
          end_time: endTime,
          start_at: iso(startAt),
          end_at: iso(endAt),
          reason,
          scheduled_minutes: s.scheduledMinutes,
          scheduled_start: iso(s.start),
          scheduled_end: iso(s.end),
          assignment_id: cand.assignment.id,
          shift_id: cand.shift.id,
          location_id: cand.location?.id ?? null,
          timezone: s.timezone,
        },
      })
      .select(COLS)
      .single();
    if (error) {
      if (error.code === "23505") throw err("dup"); // السباق: الفهرس الفريد
      throw new Error(`Unable to create permission request: ${error.message}`);
    }
    return mapRow(data as Row);
  }

  async list(organizationId?: string, employeeId?: string): Promise<PermissionRequest[]> {
    let q = this.supabase.from("employee_requests").select(COLS)
      .eq("request_type", "permission").order("created_at", { ascending: false });
    if (organizationId) q = q.eq("organization_id", organizationId);
    if (employeeId) q = q.eq("user_id", employeeId);
    const { data, error } = await q;
    if (error) throw new Error(`Unable to load permission requests: ${error.message}`);
    return ((data ?? []) as Row[]).map(mapRow);
  }
}

/* ------------------- decision helpers (admin client, org-scoped) ------------------- */

/** يحفظ اختيار الخصم (من المراجع) قبل اكتمال الموافقة. لا ينفذ أي خصم. */
export async function saveDeductionChoice(
  db: SupabaseClient, organizationId: string, requestId: string,
  choice: PermissionDeductionChoice, actorId: string,
): Promise<void> {
  const { data: row, error } = await db.from("employee_requests")
    .select("status,request_data,response_data")
    .eq("id", requestId).eq("organization_id", organizationId).eq("request_type", "permission").maybeSingle();
  if (error) throw new Error(error.message);
  if (!row || row.status !== "pending") return;

  deductionDays(choice, Number(row.request_data?.scheduled_minutes)); // تحقق فقط

  const { error: upErr } = await db.from("employee_requests").update({
    response_data: {
      ...(row.response_data ?? {}),
      deduction_choice: { ...choice, chosen_by: actorId, chosen_at: new Date().toISOString() },
    },
    updated_at: new Date().toISOString(),
  }).eq("id", requestId).eq("organization_id", organizationId).eq("status", "pending");
  if (upErr) throw new Error(upErr.message);
}

export async function rejectPermissionRequest(
  db: SupabaseClient, organizationId: string, requestId: string,
  reviewerId: string | null, reason: string | null,
): Promise<void> {
  const now = new Date().toISOString();
  const { data, error } = await db.from("employee_requests").update({
    status: "rejected", reviewed_by: reviewerId, reviewed_at: now, updated_at: now,
    response_data: reason ? { reason } : {},
  }).eq("id", requestId).eq("organization_id", organizationId)
    .eq("request_type", "permission").eq("status", "pending").select("id").maybeSingle();
  if (error) throw new Error(`permission reject failed: ${error.message}`);
  if (data) return;

  const { data: cur } = await db.from("employee_requests").select("status")
    .eq("id", requestId).eq("organization_id", organizationId).maybeSingle();
  if (cur?.status === "rejected") return; // idempotent
  throw new Error("The permission request is no longer pending.");
}

async function resolveAnnualAllowance(
  db: SupabaseClient, organizationId: string, companyId: string, userId: string,
): Promise<number> {
  const { resolveLeavePolicyAllowance } = await import(
    "@/src/enterprise/ai/agents/employeeExperience/leavePolicyAllowance"
  );
  const r = await resolveLeavePolicyAllowance({
    policyManager: new PolicyManager(db),
    organizationId, companyId, employeeId: userId, leaveType: "annual",
    userMessage: "How many days of annual leave is an employee entitled to per year?",
  });
  // لا سياسة صريحة = لا رصيد = الخصم كله من الراتب
  return r.covered && r.days !== null ? r.days : 0;
}

async function ensureAttendanceDay(
  db: SupabaseClient, organizationId: string, userId: string, rd: Record<string, any>,
): Promise<string> {
  const workDate = String(rd.permission_date);
  const find = async () => {
    const { data, error } = await db.from("attendance_days").select("id")
      .eq("organization_id", organizationId).eq("user_id", userId).eq("work_date", workDate).maybeSingle();
    if (error) throw new Error(error.message);
    return (data?.id as string | undefined) ?? null;
  };
  const existing = await find();
  if (existing) return existing;

  const { data, error } = await db.from("attendance_days").insert({
    organization_id: organizationId, user_id: userId, work_date: workDate,
    assignment_id: rd.assignment_id ?? null, shift_id: rd.shift_id ?? null, location_id: rd.location_id ?? null,
    scheduled_start: rd.scheduled_start ?? null, scheduled_end: rd.scheduled_end ?? null,
    scheduled_minutes: rd.scheduled_minutes ?? null,
    status: "scheduled", late_minutes: 0, early_leave_minutes: 0,
    evaluated_at: new Date().toISOString(),
  }).select("id").single();
  if (error) {
    if (error.code === "23505") { const again = await find(); if (again) return again; }
    throw new Error(error.message);
  }
  return data.id as string;
}

/**
 * الموافقة النهائية + تنفيذ الخصم. Idempotent: استدعاء ثاني يرجّع نفس النتيجة بدون خصم جديد.
 * يُستدعى فقط بعد اكتمال الموافقة النهائية.
 */
export async function applyPermissionApproval(
  db: SupabaseClient,
  p: { organizationId: string; requestId: string; actorId: string; choice?: PermissionDeductionChoice | null },
): Promise<AppliedPermissionDeduction> {
  const { data: row, error } = await db.from("employee_requests")
    .select("id,user_id,company_id,status,request_data,response_data")
    .eq("id", p.requestId).eq("organization_id", p.organizationId).eq("request_type", "permission").maybeSingle();
  if (error) throw new Error(error.message);
  if (!row) throw new Error("Permission request not found.");

  const prior = row.response_data?.deduction as AppliedPermissionDeduction | undefined;
  if (row.status === "approved" && prior) return { ...prior, already_applied: true };
  if (row.status !== "pending") throw new Error("The permission request is no longer pending.");

  const rd = (row.request_data ?? {}) as Record<string, any>;
  const choice: PermissionDeductionChoice =
    p.choice ?? parseDeductionChoice(row.response_data?.deduction_choice) ?? { type: "none" };
  const days = deductionDays(choice, Number(rd.scheduled_minutes));
  const leaveYear = Number(String(rd.permission_date).slice(0, 4));

  let allowance = 0;
  let dailyWage: number | null = null;
  let payrollEmployeeId: string | null = null;
  let attendanceDayId: string | null = null;

  if (days > 0) {
    allowance = await resolveAnnualAllowance(db, p.organizationId, row.company_id as string, row.user_id as string);

    const { data: emp, error: empErr } = await db.from("payroll_employees")
      .select("id,basic_salary,housing_allowance,other_allowances")
      .eq("organization_id", p.organizationId).eq("user_id", row.user_id).maybeSingle();
    if (empErr) throw new Error(empErr.message);
    if (emp && emp.basic_salary != null && emp.housing_allowance != null && emp.other_allowances != null) {
      payrollEmployeeId = emp.id as string;
      const gross = Number(emp.basic_salary) + Number(emp.housing_allowance) + Number(emp.other_allowances);
      dailyWage = gross / WAGE_DAYS_PER_MONTH; // نفس معادلة absence_deduction في الرواتب
    }
    attendanceDayId = await ensureAttendanceDay(db, p.organizationId, row.user_id as string, rd);
  }

  const { data, error: rpcError } = await db.rpc("apply_permission_request", {
    p_request_id: p.requestId,
    p_organization_id: p.organizationId,
    p_actor_id: p.actorId,
    p_deduction_type: choice.type,
    p_deduction_hours: choice.type === "hours" ? choice.hours ?? null : null,
    p_deduction_days: days,
    p_leave_year: leaveYear,
    p_allowance_days: allowance,
    p_daily_wage: dailyWage,
    p_payroll_employee_id: payrollEmployeeId,
    p_attendance_day_id: attendanceDayId,
  });
  if (rpcError) throw new Error(`permission approval failed: ${rpcError.message}`);
  return data as AppliedPermissionDeduction;
}