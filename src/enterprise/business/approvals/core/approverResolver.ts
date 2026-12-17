import type { ApprovalRepository } from "./approvalRepository";
import { ApprovalError, type StepSnapshot, type WorkflowStepRow } from "../types/approvalTypes";

/** Unique, not the requester, and still a member of the organization. */
export async function eligible(repo: ApprovalRepository, org: string, ids: string[], requesterId: string): Promise<string[]> {
  const uniq = [...new Set(ids)].filter((id) => id && id !== requesterId);
  if (!uniq.length) return [];
  const roles = await repo.membershipRoles(org, uniq);
  return uniq.filter((id) => roles.has(id));
}

/**
 * The nearest manager walking UP the department tree, starting from `userId`'s own department.
 * Skips: excluded people (the requester / the previous approver), people who are no longer
 * members, and managers on an approved leave today -> the request goes straight to the next level up.
 * Returns ONE approver, or [] when nobody up the chain is available.
 */
export async function nearestAvailableManager(
  repo: ApprovalRepository, org: string, userId: string, exclude: string[],
): Promise<string[]> {
  const chain = (await repo.managerChain(org, userId)).filter((id) => !exclude.includes(id));
  if (!chain.length) return [];
  const [roles, away] = await Promise.all([
    repo.membershipRoles(org, chain),
    repo.usersOnLeave(org, chain),
  ]);
  const pick = chain.find((id) => roles.has(id) && !away.has(id));
  return pick ? [pick] : [];
}

/**
 * Full management chain of the requester, nearest first, up to the ceiling:
 *  - the root department (depth 0) never approves;
 *  - the requester's own department manager is always included;
 *  - higher departments are included while their depth >= maxLevels
 *    (maxLevels = 1 -> up to the first level under the root; 2 -> up to the second level ...);
 *  - the requester, non-members and duplicates are dropped;
 *  - managers on an approved leave are returned with onLeave = true (shown as skipped).
 */
export async function resolveManagementChain(
  repo: ApprovalRepository, org: string, requesterId: string, maxLevels: number,
): Promise<{ id: string; onLeave: boolean }[]> {
  const path = await repo.departmentPath(org, requesterId);
  const ids: string[] = [];
  path.forEach((d, i) => {
    if (d.depth < 1) return;
    if (i > 0 && d.depth < maxLevels) return;
    const m = d.manager_user_id;
    if (m && m !== requesterId && !ids.includes(m)) ids.push(m);
  });
  if (!ids.length) return [];
  const [roles, away] = await Promise.all([repo.membershipRoles(org, ids), repo.usersOnLeave(org, ids)]);
  return ids.filter((id) => roles.has(id)).map((id) => ({ id, onLeave: away.has(id) }));
}

async function candidates(repo: ApprovalRepository, org: string, step: WorkflowStepRow, requesterId: string) {
  switch (step.approver_type) {
    case "direct_manager": {
      const m = await repo.directManager(org, requesterId);
      return m ? [m] : [];
    }
    case "department_manager":
      return nearestAvailableManager(repo, org, requesterId, [requesterId]);
    case "specific_user":
      return step.approver_user_id ? [step.approver_user_id] : [];
    case "role":
      return step.approver_role ? repo.memberIdsByRole(org, step.approver_role) : [];
    default:
      return [];
  }
}

export async function ownerFallback(repo: ApprovalRepository, org: string, requesterId: string): Promise<string[]> {
  return eligible(repo, org, await repo.memberIdsByRole(org, "owner"), requesterId);
}

/**
 * Manager of the person who just approved: the nearest available manager above THEIR department
 * (if the approver heads their own department, the search starts one level up).
 */
export async function resolveManagerOfApprover(
  repo: ApprovalRepository, org: string, approverId: string, requesterId: string,
): Promise<string[]> {
  return nearestAvailableManager(repo, org, approverId, [approverId, requesterId]);
}

/**
 * Resolves WHO may decide each step at request creation (then frozen in the instance).
 *  - the requester never approves their own request;
 *  - required step with nobody eligible -> falls back to the company owners (HR);
 *  - still nobody -> NO_APPROVER (never a silent approval);
 *  - optional step with nobody eligible -> skipped;
 *  - "previous_approver_manager" steps are resolved later, when the previous step is decided;
 *  - "management_chain" expands into ONE snapshot step per manager (+ an HR step when hr_final),
 *    so snapshot step orders are re-numbered sequentially (1..N), not copied from the workflow.
 */
export async function resolveSnapshot(
  repo: ApprovalRepository, org: string, steps: WorkflowStepRow[], requesterId: string,
): Promise<StepSnapshot[]> {
  const out: StepSnapshot[] = [];
  for (const step of [...steps].sort((a, b) => a.step_order - b.step_order)) {
    const base = () => ({ order: out.length + 1, name: step.name, approverType: step.approver_type, isRequired: step.is_required });

    if (step.approver_type === "management_chain") {
      const levels = step.max_levels ?? 1;
      const chain = await resolveManagementChain(repo, org, requesterId, levels);
      let hasActive = false;

      for (const c of chain) {
        if (c.onLeave) {
          out.push({ ...base(), isRequired: false, approverIds: [], skipped: true, skipReason: "manager_on_leave" });
        } else {
          hasActive = true;
          out.push({ ...base(), approverIds: [c.id], skipped: false });
        }
      }

      if (step.hr_final) {
        const hr = await ownerFallback(repo, org, requesterId);
        if (!hr.length) {
          throw new ApprovalError("NO_APPROVER", "No eligible HR approver for the final step.", 422);
        }
        out.push({ order: out.length + 1, name: null, approverType: "role", isRequired: true, approverIds: hr, skipped: false });
      } else if (!hasActive) {
        // nobody up the chain is available: same fallback rule as any other step
        const hr = step.is_required ? await ownerFallback(repo, org, requesterId) : [];
        if (hr.length) {
          out.push({ ...base(), approverIds: hr, skipped: false, fallbackUsed: true });
        } else if (step.is_required) {
          throw new ApprovalError("NO_APPROVER", `No eligible approver for required step ${step.step_order}.`, 422);
        } else {
          out.push({ ...base(), approverIds: [], skipped: true, skipReason: "no_eligible_approver" });
        }
      }
      continue;
    }

    if (step.approver_type === "previous_approver_manager") {
      const hasPrevious = out.some((s) => !s.skipped);
      out.push(
        hasPrevious
          ? { ...base(), approverIds: [], skipped: false, dynamic: true }
          : { ...base(), approverIds: [], skipped: true, skipReason: "no_previous_approver" },
      );
      continue;
    }

    let ids = await eligible(repo, org, await candidates(repo, org, step, requesterId), requesterId);
    let fallbackUsed = false;

    if (!ids.length && step.is_required) {
      ids = await ownerFallback(repo, org, requesterId);
      fallbackUsed = ids.length > 0;
    }

    if (!ids.length) {
      if (step.is_required) {
        throw new ApprovalError("NO_APPROVER", `No eligible approver for required step ${step.step_order}.`, 422);
      }
      out.push({ ...base(), approverIds: [], skipped: true, skipReason: "no_eligible_approver" });
      continue;
    }
    out.push({ ...base(), approverIds: ids, skipped: false, fallbackUsed });
  }
  return out;
}