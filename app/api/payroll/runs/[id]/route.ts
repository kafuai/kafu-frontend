import "server-only";
import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase-auth/admin";
import { createSupabaseServerClient } from "@/lib/supabase-auth/server";
import { resolveWorkspaceIdentity } from "@/lib/workspace-identity/tenantResolver";
import { hasPermission } from "@/lib/rbac/authorization";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { calculatePayrollItem } from "@/src/enterprise/business/payroll/payrollCalculator"

type RouteContext = { params: Promise<{ id: string }> };

const isUuid = (value: string): boolean =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

/** GET /api/payroll/runs/:id */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;

    if (!isUuid(id)) {
      return NextResponse.json({ error: "Invalid run ID" }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();
    const identity = await resolveWorkspaceIdentity(supabase);

    if (!identity?.organizationId) {
      return NextResponse.json({ error: "Workspace not found" }, { status: 403 });
    }

    if (!hasPermission(identity.role, PERMISSIONS.PAYROLL_VIEW)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { data: run, error: runError } = await supabase
      .from("payroll_runs")
      .select("id, organization_id, period_start, period_end, status")
      .eq("id", id)
      .eq("organization_id", identity.organizationId)
      .maybeSingle();

    if (runError) return NextResponse.json({ error: "Failed to load payroll run" }, { status: 500 });
    if (!run) return NextResponse.json({ error: "Payroll run not found" }, { status: 404 });

    const { data: items, error: itemsError } = await supabase
      .from("payroll_run_items")
      .select(
        "id, employee_id, basic_salary, housing_allowance, other_allowances, unpaid_leave_days, gosi_deduction, absence_deduction, other_deductions, attendance_deduction, holiday_overtime_hours, holiday_overtime_days, holiday_overtime_amount, net_salary",
      )
      .eq("payroll_run_id", id)
      .eq("organization_id", identity.organizationId);

    if (itemsError) return NextResponse.json({ error: "Failed to load payroll items" }, { status: 500 });

    const employeeIds = Array.from(new Set((items ?? []).map((i) => i.employee_id as string)));
    const employeeById = new Map<
      string,
      { employee_number: string; full_name: string; is_saudi: boolean | null; national_id: string | null; iban: string | null }
    >();

    if (employeeIds.length > 0) {
      const { data: employees, error: employeesError } = await supabase
        .from("payroll_employees")
        .select("id, employee_number, full_name, is_saudi, national_id, iban")
        .eq("organization_id", identity.organizationId)
        .in("id", employeeIds);

      if (employeesError) return NextResponse.json({ error: "Failed to load employees" }, { status: 500 });

      for (const e of employees ?? []) {
        employeeById.set(e.id, {
          employee_number: e.employee_number,
          full_name: e.full_name,
          is_saudi: e.is_saudi,
          national_id: e.national_id,
          iban: e.iban,
        });
      }
    }

    return NextResponse.json({
      run,
      items: (items ?? []).map((item) => ({
        ...item,
        ...(employeeById.get(item.employee_id as string) ?? {}),
      })),
    });
  } catch (error) {
    return NextResponse.json({ error: "Failed to load payroll run" }, { status: 500 });
  }
}

/** PATCH /api/payroll/runs/:id -> Approve or Edit Items */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    if (!isUuid(id)) return NextResponse.json({ error: "Invalid run ID" }, { status: 400 });

    const supabase = await createSupabaseServerClient();

    const { data: claimsData, error: authError } = await supabase.auth.getClaims();
    const userId = claimsData?.claims?.sub as string | undefined;
    if (authError || !userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const user = { id: userId };

    const identity = await resolveWorkspaceIdentity(supabase);
    if (!identity?.organizationId) return NextResponse.json({ error: "Workspace not found" }, { status: 403 });

    if (!hasPermission(identity.role, PERMISSIONS.PAYROLL_EMPLOYEES_MANAGE)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    
    if (body.status === "approved") {
      const { data, error } = await supabase
        .from("payroll_runs")
        .update({ status: "approved" })
        .eq("id", id)
        .eq("organization_id", identity.organizationId)
        .eq("status", "draft")
        .select()
        .maybeSingle();

      if (error || !data) return NextResponse.json({ error: "Failed to approve run. It might already be approved." }, { status: 400 });
      return NextResponse.json({ success: true, run: data });
    }

        if (body.action === "update_item" && body.itemId && body.data) {
      const num = (v: unknown) => {
        const x = Number(v);
        return Number.isFinite(x) && x >= 0 ? x : null;
      };
      const otherAllowances = num(body.data.other_allowances);
      const otherDeductions = num(body.data.other_deductions);
      const unpaidDays = num(body.data.unpaid_leave_days);

      if (otherAllowances === null || otherDeductions === null || unpaidDays === null) {
        return NextResponse.json({ error: "Invalid values." }, { status: 400 });
      }

      // لا تعديل إلا على مسير draft
      const { data: runRow } = await supabase
        .from("payroll_runs")
        .select("status")
        .eq("id", id)
        .eq("organization_id", identity.organizationId)
        .maybeSingle();
      if (!runRow) return NextResponse.json({ error: "Run not found" }, { status: 404 });
      if (runRow.status !== "draft") {
        return NextResponse.json({ error: "Only draft runs can be edited." }, { status: 400 });
      }

      const { data: existingItem } = await supabase
        .from("payroll_run_items")
        .select("id, employee_id, basic_salary, housing_allowance, attendance_deduction, holiday_overtime_days, holiday_overtime_amount")
        .eq("id", body.itemId)
        .eq("payroll_run_id", id)
        .eq("organization_id", identity.organizationId)
        .maybeSingle();

      if (!existingItem) return NextResponse.json({ error: "Item not found or unauthorized" }, { status: 404 });

      const { data: emp } = await supabase
        .from("payroll_employees")
        .select("is_saudi")
        .eq("id", existingItem.employee_id)
        .eq("organization_id", identity.organizationId)
        .maybeSingle();

      const calc = calculatePayrollItem({
        basic_salary: Number(existingItem.basic_salary),
        housing_allowance: Number(existingItem.housing_allowance),
        other_allowances: otherAllowances,
        is_saudi: emp?.is_saudi === true,
        unpaid_leave_days: unpaidDays,
        other_deductions: otherDeductions,
        attendance_deduction: Number(existingItem.attendance_deduction ?? 0),
      });

      if (calc.net_salary < 0) {
        return NextResponse.json({ error: "Net salary cannot be negative." }, { status: 400 });
      }

      const { data, error } = await supabase
        .from("payroll_run_items")
        .update({
          other_allowances: calc.other_allowances,
          other_deductions: calc.other_deductions,
          unpaid_leave_days: calc.unpaid_leave_days,
          absence_deduction: calc.absence_deduction,
          gosi_deduction: calc.gosi_deduction,
          net_salary: Math.round((calc.net_salary + Number(existingItem.holiday_overtime_amount ?? 0) + Number.EPSILON) * 100) / 100,
        })
        .eq("id", body.itemId)
        .eq("organization_id", identity.organizationId)
        .select()
        .single();

      if (error || !data) return NextResponse.json({ error: "Failed to update item." }, { status: 500 });
      return NextResponse.json({ success: true, item: data });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

/** DELETE /api/payroll/runs/:id -> Delete a draft run to recreate it */
export async function DELETE(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    if (!isUuid(id)) return NextResponse.json({ error: "Invalid run ID" }, { status: 400 });

    const supabase = await createSupabaseServerClient();

    const { data: claimsData, error: authError } = await supabase.auth.getClaims();
    const userId = claimsData?.claims?.sub as string | undefined;
    if (authError || !userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const user = { id: userId };

    const identity = await resolveWorkspaceIdentity(supabase);
    if (!identity?.organizationId) return NextResponse.json({ error: "Workspace not found" }, { status: 403 });

    if (!hasPermission(identity.role, PERMISSIONS.PAYROLL_EMPLOYEES_MANAGE)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Delete draft payroll and all application references in one database transaction.
    const admin = createSupabaseAdminClient();
    const { data: deleted, error: deleteError } = await admin.rpc("delete_draft_payroll_run", {
      p_organization_id: identity.organizationId,
      p_payroll_run_id: id,
    });
    if (deleteError) {
      console.error("Draft payroll cleanup failed:", deleteError);
      return NextResponse.json({ error: "Failed to delete draft run safely." }, { status: 500 });
    }
    if (!deleted) return NextResponse.json({ error: "Run is not a draft or has existing payroll exports." }, { status: 409 });

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}