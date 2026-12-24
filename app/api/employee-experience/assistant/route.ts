import "server-only";
import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-auth/server";
import { createSupabaseAdminClient } from "@/lib/supabase-auth/admin";
import { resolveWorkspaceIdentity } from "@/lib/workspace-identity/tenantResolver";
import { hasPermission } from "@/lib/rbac/authorization";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { LeaveManager, LeaveValidationError } from "@/src/enterprise/business/leave";
import { PolicyManager } from "@/src/enterprise/business/policies/policyManager";
import { EmploymentLetterManager } from "@/src/enterprise/business/employmentLetters/employmentLetterManager";
import { PermissionManager } from "@/src/enterprise/business/permissions/permissionManager";
import { createApprovalEngine } from "@/src/enterprise/business/approvals";
import { EmployeeExperienceAgent } from "@/src/enterprise/ai/agents/employeeExperience/employeeExperience";
import { createEmployeeExperienceAgentProfile } from "@/src/enterprise/ai/agents/employeeExperience/employeeExperienceAgentProfile";
import { runAssistant, type ChatTurn } from "@/src/enterprise/ai/agents/employeeExperience/assistant/employeeAssistant";
import { hasPendingLetter } from "@/src/enterprise/ai/agents/employeeExperience/assistant/assistantTools";
import { readToken } from "@/src/enterprise/ai/agents/employeeExperience/assistant/pendingAction";

/** POST { messages, locale } to chat, or { confirmToken, locale } to execute a confirmed action. */
export async function POST(request: Request) {
  let lang: "ar" | "en" = "ar";
  const reply = (error: string, status: number) => NextResponse.json({ error }, { status });
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return reply("Unauthorized", 401);
    const identity = await resolveWorkspaceIdentity(supabase);
    if (!hasPermission(identity.role, PERMISSIONS.EMPLOYEE_EXPERINCE_USE)) return reply("Forbidden", 403);

    const body = await request.json().catch(() => ({}));
    lang = body?.locale === "en" ? "en" : "ar";
    const { userId, organizationId, companyId } = identity;
    const admin = createSupabaseAdminClient();
    const agent = new EmployeeExperienceAgent(
      createEmployeeExperienceAgentProfile(organizationId),
      new LeaveManager(supabase),
      new PolicyManager(supabase),
      new EmploymentLetterManager(supabase),
    );

    if (typeof body?.confirmToken === "string") {
      const action = readToken(body.confirmToken, userId, organizationId);
      if (!action) return reply(lang === "ar" ? "انتهت صلاحية التأكيد، اطلب من المساعد من جديد." : "This confirmation expired. Please ask again.", 400);

      if (action.action === "leave") {
        const { type, startDate, endDate, reason } = action;
        // All validations run again at execution time.
        const { requestId } = await agent.submitLeave(
          { employeeId: userId, organizationId, companyId, type, startDate, endDate, reason }, lang,
        );
        try {
          await createApprovalEngine(admin).start(organizationId, "leave", requestId!);
        } catch (e) {
          console.error("Approval workflow could not start:", requestId, e);
        }
        return NextResponse.json({ data: { requestId, message: lang === "ar" ? "تم إرسال طلب الإجازة وهو بانتظار الموافقة ✅" : "Your leave request was submitted and is awaiting approval ✅" } });
      }

      if (action.action === "permission") {
        const { date, kind, startTime, endTime, reason } = action;
        // All validations (including duplicates) run again here.
        const permission = await new PermissionManager(supabase).request(
          { employeeId: userId, organizationId, companyId, date, kind, startTime, endTime, reason, lang },
        );
        try {
          await createApprovalEngine(admin).start(organizationId, "permission", permission.id);
        } catch (e) {
          console.error("Approval workflow could not start:", permission.id, e);
        }
        return NextResponse.json({ data: { requestId: permission.id, message: lang === "ar" ? "تم إرسال طلب الاستئذان وهو بانتظار الموافقة ✅" : "Your permission request was submitted and is awaiting approval ✅" } });
      }

      if (await hasPendingLetter({ supabase, organizationId, userId })) {
        return reply(lang === "ar" ? "لديك طلب خطاب قيد المراجعة." : "You already have a pending letter request.", 409);
      }
      const letter = await new EmploymentLetterManager(supabase).request({ employeeId: userId, organizationId, companyId, reason: action.reason });
      return NextResponse.json({ data: { requestId: letter.id, message: lang === "ar" ? "تم إرسال طلب خطاب التعريف ✅" : "Your employment letter request was submitted ✅" } });
    }

    // History is client-supplied: used only as conversation context, never for identity or writes.
    const history: ChatTurn[] = (Array.isArray(body?.messages) ? body.messages : [])
      .filter((m: any) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string")
      .slice(-16)
      .map((m: any) => ({ role: m.role, content: m.content.slice(0, 2000) }));
    if (history.at(-1)?.role !== "user") return reply("A message is required.", 400);

    const result = await runAssistant(history, { supabase, admin, userId, organizationId, companyId, lang, agent });
    return NextResponse.json({ data: result });
  } catch (error) {
    if (error instanceof LeaveValidationError) return reply(error.message, 400);
    console.error("Employee assistant failed:", error);
    return reply(lang === "ar" ? "صار خطأ، جرّب مرة ثانية." : "Something went wrong. Please try again.", 500);
  }
}