import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  LeaveManager, LeaveValidationError, calculateLeaveBalance, countLeaveDays, parseDateKey, toDateKey,
} from "@/src/enterprise/business/leave";
import { PolicyManager } from "@/src/enterprise/business/policies/policyManager";
import { EmploymentLetterManager } from "@/src/enterprise/business/employmentLetters/employmentLetterManager";
import { loadVisibleApprovals } from "@/src/enterprise/business/approvals";
import { PermissionManager } from "@/src/enterprise/business/permissions/permissionManager";
import { EmployeeExperienceAgent } from "../employeeExperience";
import { resolveLeavePolicyAllowance } from "../leavePolicyAllowance";
import { createToken } from "./pendingAction";

export type ToolContext = {
  supabase: SupabaseClient; // user session client (RLS applies)
  admin: SupabaseClient;    // only for approval progress, never exposed to the model
  userId: string;
  organizationId: string;
  companyId: string;
  lang: "ar" | "en";
  agent: EmployeeExperienceAgent;
};

export type ToolEffects = {
  pending?: { token: string; summary: string };
  nextAction?: "sick_leave_form";
};

const LEAVE = ["annual", "sick", "emergency", "unpaid", "maternity"] as const;
const REQUESTABLE = ["annual", "emergency", "unpaid", "maternity"] as const;
const LABEL = {
  annual: ["سنوية", "Annual"], emergency: ["طارئة", "Emergency"],
  unpaid: ["بدون راتب", "Unpaid"], maternity: ["أمومة", "Maternity"],
} as const;

const KINDS = ["during_shift", "late_arrival", "early_leave"] as const;

const fn = (name: string, description: string, properties: Record<string, unknown> = {}, required: string[] = []) => ({
  type: "function" as const,
  name,
  description,
  strict: false,
  parameters: { type: "object", properties, required, additionalProperties: false },
});

// No tool accepts an employee or organization id: identity always comes from the session.
export const TOOLS = [
  fn("get_my_profile", "The signed-in employee's job, contract and salary details."),
  fn("get_leave_balance", "Current-year leave balance for one leave type.", { type: { type: "string", enum: LEAVE } }, ["type"]),
  fn("get_my_requests", "The employee's leave, permission and employment letter requests with status and approval progress."),
  fn("get_company_policies", "The company's HR policies. Call before answering any policy question."),
  fn("propose_leave_request", "Validate a leave request and show the employee a confirmation button. Creates nothing. Not for sick leave.", {
    type: { type: "string", enum: REQUESTABLE },
    startDate: { type: "string", description: "YYYY-MM-DD" },
    endDate: { type: "string", description: "YYYY-MM-DD" },
    reason: { type: "string" },
  }, ["type", "startDate", "endDate"]),
  fn("propose_permission_request", "Validate a short permission (استئذان) and show a confirmation button. Creates nothing.", {
    date: { type: "string", description: "YYYY-MM-DD" },
    kind: { type: "string", enum: KINDS, description: "during_shift: leave and come back. late_arrival: arrive late. early_leave: leave and not return." },
    startTime: { type: "string", description: "HH:MM 24h, leave time. Omit for late_arrival." },
    endTime: { type: "string", description: "HH:MM 24h, return or arrival time. Omit for early_leave." },
    reason: { type: "string", description: "The employee's own reason" },
  }, ["date", "kind", "reason"]),
  fn("open_sick_leave_form", "Show the sick leave form (a medical certificate upload is required)."),
  fn("propose_employment_letter", "Show a confirmation button for an employment letter request. Creates nothing.", {
    reason: { type: "string", description: "Purpose or addressee of the letter" },
  }, ["reason"]),
];

export async function hasPendingLetter(ctx: Pick<ToolContext, "supabase" | "organizationId" | "userId">) {
  const list = await new EmploymentLetterManager(ctx.supabase).list(ctx.organizationId, ctx.userId);
  return list.some((l) => l.status === "pending");
}

export async function runTool(
  name: string, args: Record<string, unknown>, ctx: ToolContext, effects: ToolEffects,
): Promise<unknown> {
  const { supabase, userId, organizationId, companyId, lang } = ctx;
  const leaves = new LeaveManager(supabase);
  const policies = new PolicyManager(supabase);
  const exp = () => Date.now() + 10 * 60_000;
  const i = lang === "ar" ? 0 : 1;

  try {
    switch (name) {
      case "get_my_profile": {
        // Deliberately excludes national ID, IBAN, bank, phone and birth date.
        const { data, error } = await supabase.from("payroll_employees")
          .select("full_name,employee_number,job_title,department,hire_date,contract_type,contract_start_date,contract_end_date,basic_salary,housing_allowance,other_allowances")
          .eq("organization_id", organizationId).eq("user_id", userId).maybeSingle();
        if (error) throw new Error(error.message);
        return data ?? { error: "No employee record is linked to this account." };
      }
      case "get_leave_balance": {
        const type = LEAVE.find((t) => t === args.type);
        if (!type) return { error: "Unknown leave type." };
        const year = Number(toDateKey(Date.now()).slice(0, 4));
        const policy = await resolveLeavePolicyAllowance({
          policyManager: policies, organizationId, companyId, employeeId: userId, leaveType: type,
          userMessage: `How many days of ${type} leave is an employee entitled to per year?`,
        });
        const previousUsage = await leaves.getPreviousLeaveUsage(organizationId, userId, type, year);
        if (!policy.covered || policy.days === null) {
          return { type, year, usedDays: previousUsage?.days ?? 0, allowance: null, note: "No explicit yearly allowance in company policy." };
        }
        const { days: workingDays } = await policies.getWorkingDays(organizationId, type);
        return {
          type,
          ...calculateLeaveBalance({
            type, year, allowance: policy.days, previousUsage, workingDays,
            existing: await leaves.list(organizationId, userId),
          }),
        };
      }
      case "get_my_requests": {
        const [myLeaves, permissions, letters, approvals] = await Promise.all([
          leaves.list(organizationId, userId),
          new PermissionManager(supabase).list(organizationId, userId),
          new EmploymentLetterManager(supabase).list(organizationId, userId),
          loadVisibleApprovals(ctx.admin, organizationId, userId, false, true),
        ]);
        return {
          leaves: myLeaves.slice(0, 15).map((l) => {
            const a = approvals.views.get(`leave:${l.id}`);
            const step = a?.status === "pending" ? a.steps.find((s) => s.order === a.currentStep) : undefined;
            return {
              type: l.type, status: l.status, from: toDateKey(l.startDate), to: toDateKey(l.endDate),
              submitted: toDateKey(l.createdAt), waitingFor: step?.approvers ?? null,
              decisionNotes: a?.steps.flatMap((s) => (s.decision?.note ? [s.decision.note] : [])) ?? [],
            };
          }),
          permissions: permissions.slice(0, 15).map((r) => {
            const a = approvals.views.get(`permission:${r.id}`);
            const step = a?.status === "pending" ? a.steps.find((s) => s.order === a.currentStep) : undefined;
            return {
              status: r.status, kind: r.kind, date: r.permissionDate, from: r.startTime, to: r.endTime,
              waitingFor: step?.approvers ?? null, deduction: r.deduction,
              decisionNotes: a?.steps.flatMap((s) => (s.decision?.note ? [s.decision.note] : [])) ?? [],
            };
          }),
          employmentLetters: letters.slice(0, 10).map((l) => ({ status: l.status, submitted: toDateKey(l.createdAt), reason: l.reason })),
        };
      }
      case "get_company_policies": {
        const all = await policies.listForOrganization(organizationId);
        return all.slice(0, 20).map((p) => ({ title: p.title, category: p.category, content: p.content.slice(0, 3000) }));
      }
      case "propose_leave_request": {
        const type = REQUESTABLE.find((t) => t === args.type);
        const startDate = parseDateKey(String(args.startDate));
        const endDate = parseDateKey(String(args.endDate));
        if (!type || startDate === null || endDate === null) return { error: "Invalid leave type or dates." };
        const reason = String(args.reason ?? "").trim().slice(0, 500) || LABEL[type][i];
        await ctx.agent.submitLeave({ employeeId: userId, organizationId, companyId, type, startDate, endDate, reason }, lang, true);
        const { days: workingDays } = await policies.getWorkingDays(organizationId, type);
        const days = countLeaveDays(startDate, endDate, workingDays);
        const summary = lang === "ar"
          ? `إجازة ${LABEL[type][0]} من ${args.startDate} إلى ${args.endDate} (${days} يوم محتسب). السبب: ${reason}`
          : `${LABEL[type][1]} leave, ${args.startDate} to ${args.endDate} (${days} counted day(s)). Reason: ${reason}`;
        effects.pending = { summary, token: createToken({ action: "leave", userId, organizationId, exp: exp(), type, startDate, endDate, reason }) };
        return { awaitingEmployeeConfirmation: true, summary };
      }
      case "propose_employment_letter": {
        if (await hasPendingLetter(ctx)) return { error: "An employment letter request is already pending." };
        const reason = String(args.reason ?? "").trim().slice(0, 500);
        if (!reason) return { error: "Ask the employee for the purpose of the letter." };
        const summary = lang === "ar" ? `طلب خطاب تعريف: ${reason}` : `Employment letter request: ${reason}`;
        effects.pending = { summary, token: createToken({ action: "letter", userId, organizationId, exp: exp(), reason }) };
        return { awaitingEmployeeConfirmation: true, summary };
      }
      case "propose_permission_request": {
        const kind = KINDS.find((k) => k === args.kind);
        if (!kind) return { error: "Unknown permission kind." };
        const input = {
          date: String(args.date ?? ""), kind, reason: String(args.reason ?? "").trim(),
          startTime: String(args.startTime ?? ""), endTime: String(args.endTime ?? ""),
        };
        const checked = await new PermissionManager(supabase).request(
          { ...input, employeeId: userId, organizationId, companyId, lang, dryRun: true },
        );
        const times = `${checked.startTime} - ${checked.endTime}`;
        const summary = lang === "ar"
          ? `استئذان بتاريخ ${input.date}، من ${times}. السبب: ${input.reason}`
          : `Permission on ${input.date}, ${times}. Reason: ${input.reason}`;
        effects.pending = { summary, token: createToken({ action: "permission", userId, organizationId, exp: exp(), ...input }) };
        return { awaitingEmployeeConfirmation: true, summary };
      }
      case "open_sick_leave_form":
        effects.nextAction = "sick_leave_form";
        return { formShown: true };
      default:
        return { error: "Unknown tool." };
    }
  } catch (error) {
    if (error instanceof LeaveValidationError) return { error: error.message };
    console.error("Assistant tool failed:", name, error);
    return { error: "This information or action is unavailable right now." };
  }
}