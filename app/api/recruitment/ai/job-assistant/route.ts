import "server-only";
import { NextResponse } from "next/server";

import { PERMISSIONS } from "@/lib/rbac/permissions";
import { getRecruitmentContext } from "@/src/enterprise/business/recruitment/core/recruitmentContext";
import { JobAssistantService } from "@/src/enterprise/business/recruitment/ai/JobAssistantService";

export const maxDuration = 60;

const STATUS = { invalid_input: 400, rate_limited: 429, ai_failed: 502, invalid_output: 502 } as const;

/**
 * POST { action, language: "ar" | "en", prompt?, job? } -> an EDITABLE DRAFT.
 * Nothing is saved or published: the HR form applies the draft and the user saves it.
 * The description language is chosen explicitly (it never depends on the prompt's language).
 */
export async function POST(request: Request) {
  const ctx = await getRecruitmentContext(PERMISSIONS.RECRUITMENT_MANAGE);
  if ("error" in ctx) return ctx.error;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });

  const result = await new JobAssistantService().run({
    userId: ctx.user.id,
    companyId: ctx.companyId,
    organizationId: ctx.organizationId,
    request: { action: body.action, language: body.language, prompt: body.prompt, job: body.job },
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.message, code: result.reason }, { status: STATUS[result.reason] });
  }
  return NextResponse.json({ data: result.draft });
}