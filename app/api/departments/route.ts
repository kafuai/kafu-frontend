import "server-only";
import { NextResponse } from "next/server";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { approvalErrorResponse, getApprovalContext } from "@/src/enterprise/business/approvals/core/approvalContext";
import { ApprovalError, ApprovalRepository } from "@/src/enterprise/business/approvals";
import { isUuid } from "@/src/enterprise/business/attendance/core/attendanceContext";

export async function GET() {
  try {
    const ctx = await getApprovalContext(PERMISSIONS.APPROVALS_MANAGE);
    if ("error" in ctx) return ctx.error;
    const { db, organizationId: org } = ctx;

    const repo = new ApprovalRepository(db);
    const [nodes, m, mem, emps] = await Promise.all([
      repo.departmentNodes(org),
      db.from("department_members").select("department_id,user_id").eq("organization_id", org),
      db.from("organization_memberships").select("user_id,role").eq("organization_id", org),
      db.from("payroll_employees").select("user_id,full_name").eq("organization_id", org),
    ]);
    for (const r of [m, mem, emps]) if (r.error) throw new Error(r.error.message);

    // ALL organization members (not only owner/manager), so every employee shows a real name.
    const members = (mem.data ?? []).filter((x) => String(x.role ?? "").toLowerCase() !== "admin");
    const profileNames = await repo.profileNames(members.map((x) => x.user_id as string));
    const payrollNames = new Map(
      (emps.data ?? []).filter((e) => e.user_id && e.full_name?.trim()).map((e) => [e.user_id as string, (e.full_name as string).trim()]),
    );
    const nameOf = (id: string) => payrollNames.get(id) ?? profileNames.get(id) ?? id;
    const who = (userId: string) => ({ userId, name: nameOf(userId) });

    const assignments: Record<string, string> = {}; // userId -> departmentId
    for (const r of m.data ?? []) assignments[r.user_id as string] = r.department_id as string;

    // depth-first order so the UI (and dropdowns) follow the tree
    const kids = new Map<string | null, typeof nodes>();
    for (const n of nodes) {
      const list = kids.get(n.parent_id) ?? [];
      list.push(n);
      kids.set(n.parent_id, list);
    }
    for (const list of kids.values()) list.sort((a, b) => a.name.localeCompare(b.name));

    const data: unknown[] = [];
    const walk = (parent: string | null, trail: string[]) => {
      for (const dep of kids.get(parent) ?? []) {
        const path = [...trail, dep.name];
        data.push({
          id: dep.id,
          name: dep.name,
          parentId: dep.parent_id,
          depth: trail.length,
          path: path.join(" › "),
          managerUserId: dep.manager_user_id,
          manager: dep.manager_user_id ? who(dep.manager_user_id) : null,
          members: (m.data ?? []).filter((x) => x.department_id === dep.id).map((x) => who(x.user_id as string)),
        });
        walk(dep.id, path);
      }
    };
    walk(null, []);

    const employees = members
      .map((x) => ({
        userId: x.user_id as string,
        name: nameOf(x.user_id as string),
        role: String(x.role ?? ""),
        departmentId: assignments[x.user_id as string] ?? null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    // Only owner/manager roles can head a department.
    const candidates = employees.filter((p) => ["owner", "manager"].includes(p.role.toLowerCase()));

    return NextResponse.json({ data, assignments, candidates, employees });
  } catch (e) {
    return approvalErrorResponse(e);
  }
}

/** POST { name, parentId? } */
export async function POST(request: Request) {
  try {
    const ctx = await getApprovalContext(PERMISSIONS.APPROVALS_MANAGE);
    if ("error" in ctx) return ctx.error;
    const body = await request.json().catch(() => ({}));
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    if (!name || name.length > 80) throw new ApprovalError("INVALID_NAME", "Department name (1–80 chars) is required.", 400);

    const parentId = body?.parentId ?? null;
    if (parentId !== null) {
      if (!isUuid(parentId)) throw new ApprovalError("INVALID_PARENT", "Invalid parent department.", 400);
      const parent = await ctx.db.from("departments").select("id")
        .eq("id", parentId).eq("organization_id", ctx.organizationId).maybeSingle();
      if (parent.error) throw new Error(parent.error.message);
      if (!parent.data) throw new ApprovalError("NOT_FOUND", "Parent department not found.", 404);
    }

    const { data, error } = await ctx.db.from("departments")
      .insert({ organization_id: ctx.organizationId, name, parent_id: parentId })
      .select("id,name,parent_id").single();
    if (error) {
      if (error.code === "23505") throw new ApprovalError("DUPLICATE", "A department with this name already exists.", 409);
      throw new Error(error.message);
    }
    return NextResponse.json({ data }, { status: 201 });
  } catch (e) {
    return approvalErrorResponse(e);
  }
}