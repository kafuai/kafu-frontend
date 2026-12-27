import "server-only";
import { NextResponse } from "next/server";
import { PolicyManager } from "@/src/enterprise/business/policies/policyManager";
import { createSupabaseServerClient } from "@/lib/supabase-auth/server";
import { resolveWorkspaceIdentity } from "@/lib/workspace-identity/tenantResolver";
import { EmployeeExperienceAgent } from "@/src/enterprise/ai/agents/employeeExperience/employeeExperience";
import { createEmployeeExperienceAgentProfile } from "@/src/enterprise/ai/agents/employeeExperience/employeeExperienceAgentProfile";
import { resolveLeavePolicyAllowance } from "@/src/enterprise/ai/agents/employeeExperience/leavePolicyAllowance";
import { PermissionManager, toPermissionView, type PermissionView } from "@/src/enterprise/business/permissions/permissionManager";

import {
  LeaveManager,
  LeaveValidationError,
  calculateLeaveBalance,
  countLeaveDays,
  type LeaveType,
} from "@/src/enterprise/business/leave";

import { EmploymentLetterManager } from "@/src/enterprise/business/employmentLetters/employmentLetterManager";
import { createSupabaseAdminClient } from "@/lib/supabase-auth/admin";
import { hasPermission } from "@/lib/rbac/authorization";
import { PERMISSIONS } from "@/lib/rbac/permissions";

import {
  createApprovalEngine,
  loadVisibleApprovals,
  type ApprovalView,
} from "@/src/enterprise/business/approvals";

type CombinedItem = {
  id: string;
  employeeId: string;
  requestType: "leave" | "employment_letter" | "attendance_correction" | "permission";
  status: string;
  reason: string;
  createdAt: number;
  reviewedBy: string | null;
  reviewedAt: number | null;
  startDate?: number;
  endDate?: number;
  leaveType?: string;
  attachment?: { fileName: string; mimeType: string; sizeBytes: number } | null;
  correctionType?: string;
  workDate?: string;
  leaveBalance: Record<string, number> | null;
  approval: ApprovalView | null;
  canDecide: boolean;
  permission?: PermissionView;
};

export async function GET(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const identity = await resolveWorkspaceIdentity(supabase);
    const url = new URL(request.url);
    const mineOnly = url.searchParams.get("mine") === "true";

    // Without ?page the response returns everything (employee page keeps working).
    const paginate = url.searchParams.has("page");
    const page = Math.max(1, Math.floor(Number(url.searchParams.get("page"))) || 1);
    const pageSize = Math.min(50, Math.max(1, Math.floor(Number(url.searchParams.get("pageSize"))) || 5));
    const statusFilter = url.searchParams.get("status") ?? "all";
    const search = (url.searchParams.get("search") ?? "").trim().toLowerCase();

    const role = identity.role ?? "";

    // Organization-wide visibility is deliberately separate from workflow participation
    // and from permission to manage workflow configuration.
    const canViewAllRequests = hasPermission(role, PERMISSIONS.REQUESTS_VIEW_ALL);
    const canViewRequests =
      hasPermission(role, PERMISSIONS.REQUESTS_VIEW) ||
      canViewAllRequests ||
      hasPermission(role, PERMISSIONS.APPROVALS_VIEW);

    // Anyone can read THEIR OWN requests; the company-wide / approver view needs requests.view.
    if (!mineOnly && !canViewRequests) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // HR / owner: sees everything and decides requests that have no workflow.
    const canManage = hasPermission(role, PERMISSIONS.APPROVALS_MANAGE);
    // Employment letters have no workflow yet: same people as before (requests.manage).
    const canManageLetters = hasPermission(role, PERMISSIONS.REQUESTS_MANAGE);

    const adminClient = createSupabaseAdminClient();

    // Non-mine view lists other employees' rows, so it is filtered below in code (explicit org scope).
    const leaveManager = new LeaveManager(mineOnly ? supabase : adminClient);
    const employmentLetterManager = new EmploymentLetterManager(supabase);
    const permissionManager = new PermissionManager(mineOnly ? supabase : adminClient);

    const employeeIdFilter = mineOnly ? identity.userId : undefined;

    const [allLeave, allLetters, allPermissions, approvals] = await Promise.all([
      leaveManager.list(identity.organizationId, employeeIdFilter),
      employmentLetterManager.list(identity.organizationId, employeeIdFilter),
      permissionManager.list(identity.organizationId, employeeIdFilter),
      mineOnly
        ? null
        : loadVisibleApprovals(adminClient, identity.organizationId, identity.userId, canManage),
    ]);
    const leaveRequests = mineOnly || canManage
      ? allLeave
      : allLeave.filter((l) => approvals!.views.has(`leave:${l.id}`));

    const letterRequests = mineOnly || canManageLetters ? allLetters : [];

    const permissionRequests = mineOnly || canManage
      ? allPermissions
      : allPermissions.filter((p) => approvals!.views.has(`permission:${p.id}`));

    // Attendance corrections/disputes are listed here only when they run through a workflow.
    type CorrectionRow = {
      id: string; user_id: string; status: string; correction_type: string; work_date: string;
      reason: string; created_at: string; reviewed_by: string | null; reviewed_at: string | null;
    };
    let correctionRows: CorrectionRow[] = [];
    const correctionIds = approvals
      ? approvals.instances.filter((i) => i.subject_type === "attendance_correction").map((i) => i.request_id)
      : [];
    if (correctionIds.length > 0) {
      const { data, error } = await adminClient
        .from("attendance_corrections")
        .select("id,user_id,status,correction_type,work_date,reason,created_at,reviewed_by,reviewed_at")
        .eq("organization_id", identity.organizationId)
        .in("id", correctionIds);
      if (error) throw new Error(`Unable to load correction requests: ${error.message}`);
      correctionRows = (data ?? []) as CorrectionRow[];
    }
    const viewOf = (kind: "leave" | "attendance_correction" | "permission", id: string): ApprovalView | null =>
      approvals?.views.get(`${kind}:${id}`) ?? null;

    // 1) Light list: balances are added later, for the current page only.
    const combined: CombinedItem[] = [
      ...leaveRequests.map((leave): CombinedItem => {
        const approval = viewOf("leave", leave.id);
        return {
          id: leave.id,
          employeeId: leave.employeeId,
          requestType: "leave",
          leaveType: leave.type,
          attachment: leave.attachment
            ? { fileName: leave.attachment.fileName, mimeType: leave.attachment.mimeType, sizeBytes: leave.attachment.sizeBytes }
            : null,
          status: leave.status,
          reason: leave.reason,
          startDate: leave.startDate,
          endDate: leave.endDate,
          createdAt: leave.createdAt,
          reviewedBy: leave.reviewedBy,
          reviewedAt: leave.reviewedAt,
          leaveBalance: null,
          approval,
          // workflow => only the current approver; no workflow => HR/owner
          canDecide: approval ? approval.canDecide : !mineOnly && canManage && leave.status === "pending",
        };
      }),
      ...permissionRequests.map((p): CombinedItem => {
        const approval = viewOf("permission", p.id);
        return {
          id: p.id,
          employeeId: p.employeeId,
          requestType: "permission",
          status: p.status,
          reason: p.reason,
          createdAt: p.createdAt,
          reviewedBy: p.reviewedBy,
          reviewedAt: p.reviewedAt,
          leaveBalance: null,
          approval,
          canDecide: approval ? approval.canDecide : !mineOnly && canManage && p.status === "pending",
          permission: toPermissionView(p),
        };
      }),
      ...letterRequests.map((letter): CombinedItem => ({
        id: letter.id,
        employeeId: letter.employeeId,
        requestType: "employment_letter",
        status: letter.status,
        reason: letter.reason,
        createdAt: letter.createdAt,
        reviewedBy: letter.reviewedBy,
        reviewedAt: letter.reviewedAt,
        leaveBalance: null,
        approval: null,
        canDecide: !mineOnly && canManageLetters && letter.status === "pending",
      })),
      ...correctionRows.map((c): CombinedItem => {
        const approval = viewOf("attendance_correction", c.id);
        return {
          id: c.id,
          employeeId: c.user_id,
          requestType: "attendance_correction",
          status: c.status,
          reason: c.reason,
          correctionType: c.correction_type,
          workDate: c.work_date,
          createdAt: new Date(c.created_at).getTime(),
          reviewedBy: c.reviewed_by,
          reviewedAt: c.reviewed_at ? new Date(c.reviewed_at).getTime() : null,
          leaveBalance: null,
          approval,
          canDecide: approval ? approval.canDecide : false,
        };
      }),
    ].sort((a, b) => b.createdAt - a.createdAt);

    // 2) Names (needed for search)
    const profileIds = Array.from(
      new Set([
        ...combined.map((item) => item.employeeId),
        ...combined.map((item) => item.reviewedBy).filter((id): id is string => Boolean(id)),
      ]),
    );

    let profilesById = new Map<string, string>();

    if (profileIds.length > 0) {
      const { data: profiles, error: profilesError } = await adminClient
        .from("profiles")
        .select("id, full_name, email")
        .in("id", profileIds);

      if (profilesError) {
        console.error("Failed to load employee/reviewer profiles:", profilesError);
      } else {
        profilesById = new Map(
          (profiles ?? []).map((profile) => [
            profile.id,
            profile.full_name?.trim() || profile.email || profile.id,
          ]),
        );
      }
    }

    const named = combined.map((item) => ({
      ...item,
      employeeName: profilesById.get(item.employeeId) ?? item.employeeId,
      reviewedByName: item.reviewedBy ? profilesById.get(item.reviewedBy) ?? item.reviewedBy : null,
    }));

    // 3) Stats, filter, slice
    const stats = {
      pending: named.filter((r) => r.status === "pending").length,
      approved: named.filter((r) => r.status === "approved").length,
      rejected: named.filter((r) => r.status === "rejected").length,
    };

    const filtered = named.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (!search) return true;
      const reference = `req-${r.id.replace(/-/g, "").slice(-6)}`;
      return [r.id, reference, r.employeeId, r.employeeName, r.reason ?? ""].some((value) =>
        value.toLowerCase().includes(search),
      );
    });

    const total = filtered.length;
    const totalPages = paginate ? Math.max(1, Math.ceil(total / pageSize)) : 1;
    const currentPage = Math.min(page, totalPages);
    const pageItems = paginate
      ? filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize)
      : filtered;

    // 4) Balances for this page only. An AI failure only hides the balance.
    const policyManager = new PolicyManager(supabase);

    const typesToResolve = new Set<LeaveType>(
      pageItems
        .filter((r) => r.requestType === "leave" && (mineOnly || r.status === "pending"))
        .map((r) => r.leaveType as LeaveType),
    );
    if (mineOnly) typesToResolve.add("annual");
    typesToResolve.delete("other");

    const allowanceByType = new Map<LeaveType, number | null>();
    const workingDaysByType = new Map<LeaveType, number[]>();

    await Promise.all(
      Array.from(typesToResolve).map(async (type) => {
        try {
            const [{ days }, policy] = await Promise.all([
            policyManager.getWorkingDays(identity.organizationId, type),
            resolveLeavePolicyAllowance({
              policyManager,
              organizationId: identity.organizationId,
              companyId: identity.companyId,
              employeeId: identity.userId,
              leaveType: type,
              userMessage: `How many days of ${type} leave is an employee entitled to per year?`,
            }),
          ]);
          workingDaysByType.set(type, days);
          allowanceByType.set(type, policy.covered ? policy.days : null);
        } catch (error) {
          console.error(`Failed to resolve ${type} leave allowance:`, error);
          allowanceByType.set(type, null);
        }
      }),
    );

    // Balances use ALL leave of each employee (not only the visible ones).
    const leaveByEmployee = new Map<string, typeof allLeave>();
    for (const leave of allLeave) {
      const list = leaveByEmployee.get(leave.employeeId) ?? [];
      list.push(leave);
      leaveByEmployee.set(leave.employeeId, list);
    }

    const usageEmployeeIds = Array.from(
      new Set([identity.userId, ...pageItems.map((item) => item.employeeId)]),
    );

    const { data: previousUsageRows, error: previousUsageError } = await adminClient
      .from("employee_leave_usage")
      .select("employee_user_id, leave_type, leave_year, used_days")
      .eq("organization_id", identity.organizationId)
      .in("employee_user_id", usageEmployeeIds);

    if (previousUsageError) {
      throw new Error(`Unable to load previous leave usage: ${previousUsageError.message}`);
    }

    const previousUsageByEmployee = new Map<string, { days: number }>();
    for (const row of previousUsageRows ?? []) {
      previousUsageByEmployee.set(
        `${row.employee_user_id}:${row.leave_type}:${row.leave_year}`,
        { days: Number(row.used_days) },
      );
    }

    const previousUsageOf = (employeeId: string, type: LeaveType, year: number) =>
      previousUsageByEmployee.get(`${employeeId}:${type}:${year}`) ?? null;

    const data = pageItems.map((item) => {
      if (item.requestType !== "leave") return item;

      const type = item.leaveType as LeaveType;
      const allowance = allowanceByType.get(type) ?? null;
      if (allowance === null) return item;

      const year = new Date(item.startDate!).getUTCFullYear();
      const workingDays = workingDaysByType.get(type);
      const balance = calculateLeaveBalance({
        type,
        year,
        allowance,
        existing: leaveByEmployee.get(item.employeeId) ?? [],
        previousUsage: previousUsageOf(item.employeeId, type, year),
        excludeRequestId: item.id, // employee balance BEFORE this request
        workingDays,
      });
      const requested = countLeaveDays(item.startDate!, item.endDate!, workingDays);

      return {
        ...item,
        leaveBalance: { ...balance, requested, remainingAfter: balance.remaining - requested },
      };
    });

    // Current employee balances (employee page only, ?mine=true).
    const balances: Record<string, ReturnType<typeof calculateLeaveBalance>> = {};

    if (mineOnly) {
      const currentYear = Number(
        new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh", year: "numeric" }).format(new Date()),
      );

      for (const [type, allowance] of allowanceByType) {
        if (allowance === null) continue;
        balances[type] = calculateLeaveBalance({
          type,
          year: currentYear,
          allowance,
          existing: allLeave,
          previousUsage: previousUsageOf(identity.userId, type, currentYear),
          workingDays: workingDaysByType.get(type),
        });
      }
    }

    return NextResponse.json({
      data,
      balance: balances.annual ?? null,
      balances,
      canManage,
      stats,
      total,
      totalPages,
      page: currentPage,
    });
  } catch (error) {
    console.error("Employee Experience requests fetch failed:", error);

    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to load employee requests." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const identity = await resolveWorkspaceIdentity(supabase);

    const body = await request.json();

    const message = typeof body.message === "string" ? body.message.trim() : "";
    const locale = typeof body.locale === "string" ? body.locale : undefined;

    if (!message) {
      return NextResponse.json({ error: "A message is required." }, { status: 400 });
    }

    const profile = createEmployeeExperienceAgentProfile(identity.organizationId);

    const agent = new EmployeeExperienceAgent(
      profile,
      new LeaveManager(supabase),
      new PolicyManager(supabase),
      new EmploymentLetterManager(supabase),
    );

    const result = await agent.execute({
      message,
      employeeId: identity.userId,
      organizationId: identity.organizationId,
      companyId: identity.companyId,
      locale,
    });

    // Start the company's approval workflow for the new leave request (if one is active).
    if (result.type === "leave_request" && result.requestId) {
      try {
        await createApprovalEngine(createSupabaseAdminClient()).start(
          identity.organizationId,
          "leave",
          result.requestId,
        );
      } catch (approvalError) {
        // The request is saved; it stays on the direct HR path if the workflow can't start.
        console.error("Approval workflow could not start for leave request:", result.requestId, approvalError);
      }
    }

    return NextResponse.json({
      data: result,
      agent: { id: profile.id, name: profile.name, status: profile.status },
    });
  } catch (error) {
    if (error instanceof LeaveValidationError) {
      return NextResponse.json({ error: error.message, errors: error.errors }, { status: 400 });
    }
    console.error("Employee Experience Agent failed:", error);

    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Agent execution failed." },
      { status: 500 },
    );
  }
}