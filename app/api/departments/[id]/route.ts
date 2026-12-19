import "server-only";
import { NextResponse } from "next/server";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { approvalErrorResponse, getApprovalContext } from "@/src/enterprise/business/approvals/core/approvalContext";
import { ApprovalError, ApprovalRepository } from "@/src/enterprise/business/approvals";
import { isUuid } from "@/src/enterprise/business/attendance/core/attendanceContext";

type RouteContext = { params: Promise<{ id: string }> };

/** PATCH { name?, parentId?: string | null, managerUserId?: string | null } */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const ctx = await getApprovalContext(PERMISSIONS.APPROVALS_MANAGE);
    if ("error" in ctx) return ctx.error;
    const { db, organizationId: org } = ctx;
    const { id } = await context.params;
    if (!isUuid(id)) throw new ApprovalError("INVALID_ID", "Invalid ID.", 400);
    const body = await request.json().catch(() => ({}));

    const repo = new ApprovalRepository(db);
    const nodes = await repo.departmentNodes(org);
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const current = byId.get(id);
    if (!current) throw new ApprovalError("NOT_FOUND", "Department not found.", 404);

    const patch: Record<string, unknown> = {};

    if ("name" in body) {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (!name || name.length > 80) throw new ApprovalError("INVALID_NAME", "Department name (1–80 chars) is required.", 400);
      patch.name = name;
    }

    if ("parentId" in body) {
      const parentId = body.parentId ?? null;
      if (parentId !== null) {
        if (!isUuid(parentId)) throw new ApprovalError("INVALID_PARENT", "Invalid parent department.", 400);
        if (parentId === id) throw new ApprovalError("INVALID_PARENT", "A department cannot be its own parent.", 422);
        if (!byId.has(parentId)) throw new ApprovalError("NOT_FOUND", "Parent department not found.", 404);
        // never move a department under one of its own descendants
        let cursor: string | null = parentId;
        const seen = new Set<string>();
        while (cursor && !seen.has(cursor)) {
          if (cursor === id) throw new ApprovalError("CYCLE", "A department cannot be moved under its own sub-department.", 422);
          seen.add(cursor);
          cursor = byId.get(cursor)?.parent_id ?? null;
        }
      }
      patch.parent_id = parentId;
    }

    if ("managerUserId" in body) {
      const managerId = body.managerUserId ?? null;
      if (managerId !== null) {
        if (!isUuid(managerId)) throw new ApprovalError("INVALID_HEAD", "Invalid manager.", 400);
        const roles = await repo.membershipRoles(org, [managerId]);
        if (!["owner", "manager"].includes(roles.get(managerId) ?? "")) {
          throw new ApprovalError("INVALID_HEAD", "A department manager must be a manager or owner of this company.", 422);
        }
      }
      patch.manager_user_id = managerId;
    }

    if (Object.keys(patch).length === 0) throw new ApprovalError("NOTHING_TO_UPDATE", "Nothing to update.", 400);

    const { data, error } = await db.from("departments").update(patch)
      .eq("id", id).eq("organization_id", org)
      .select("id,name,parent_id,manager_user_id").maybeSingle();
    if (error) {
      if (error.code === "23505") throw new ApprovalError("DUPLICATE", "A department with this name already exists.", 409);
      if (/cycle/i.test(error.message)) throw new ApprovalError("CYCLE", "A department cannot be moved under its own sub-department.", 422);
      throw new Error(error.message);
    }
    if (!data) throw new ApprovalError("NOT_FOUND", "Department not found.", 404);

    // keep the text column used by payroll/attendance screens in sync (best effort)
    if (typeof patch.name === "string" && patch.name !== current.name) {
      const members = await db.from("department_members").select("user_id")
        .eq("organization_id", org).eq("department_id", id);
      const userIds = (members.data ?? []).map((r) => r.user_id as string);
      if (userIds.length) {
        await db.from("payroll_employees").update({ department: patch.name as string })
          .eq("organization_id", org).in("user_id", userIds);
      }
    }

    return NextResponse.json({ data });
  } catch (e) {
    return approvalErrorResponse(e);
  }
}

/** A department with sub-departments cannot be deleted. Open approvals keep their frozen approvers. */
export async function DELETE(_req: Request, context: RouteContext) {
  try {
    const ctx = await getApprovalContext(PERMISSIONS.APPROVALS_MANAGE);
    if ("error" in ctx) return ctx.error;
    const { db, organizationId: org } = ctx;
    const { id } = await context.params;
    if (!isUuid(id)) throw new ApprovalError("INVALID_ID", "Invalid ID.", 400);

    const nodes = await new ApprovalRepository(db).departmentNodes(org);
    const current = nodes.find((n) => n.id === id);
    if (!current) throw new ApprovalError("NOT_FOUND", "Department not found.", 404);
    if (nodes.some((n) => n.parent_id === id)) {
      throw new ApprovalError("HAS_CHILDREN", "Move or delete the sub-departments first.", 409);
    }

    const members = await db.from("department_members").select("user_id")
      .eq("organization_id", org).eq("department_id", id);
    if (members.error) throw new Error(members.error.message);
    const userIds = (members.data ?? []).map((r) => r.user_id as string);

    const rm = await db.from("department_members").delete().eq("organization_id", org).eq("department_id", id);
    if (rm.error) throw new Error(rm.error.message);

    const { error } = await db.from("departments").delete().eq("id", id).eq("organization_id", org);
    if (error) throw new Error(error.message);

    if (userIds.length) {
      await db.from("payroll_employees").update({ department: null })
        .eq("organization_id", org).in("user_id", userIds).eq("department", current.name);
    }
    return NextResponse.json({ success: true });
  } catch (e) {
    return approvalErrorResponse(e);
  }
}