import "server-only";
import { NextResponse } from "next/server";

import { PERMISSIONS } from "@/lib/rbac/permissions";
import {
  getRecruitmentContext,
  recruitmentCapabilities,
} from "@/src/enterprise/business/recruitment/core/recruitmentContext";
import { jobErrorResponse } from "@/src/enterprise/business/recruitment/core/jobManager";
import { SettingsManager } from "@/src/enterprise/business/recruitment/core/settingsManager";
import { RecruitmentAIService } from "@/src/enterprise/business/recruitment/ai/RecruitmentAIService";
import { validateSettingsInput } from "@/src/enterprise/business/recruitment/utils/settingsValidation";

/** GET -> owner settings + the organization's AI quota usage (read-only here). */
export async function GET() {
  try {
    const ctx = await getRecruitmentContext(PERMISSIONS.RECRUITMENT_VIEW);
    if ("error" in ctx) return ctx.error;

    const ai = new RecruitmentAIService(ctx.admin);
    const [data, quota] = await Promise.all([ai.loadSettings(ctx.organizationId), ai.getQuotaStatus(ctx.organizationId)]);
    return NextResponse.json({ data, quota, can: recruitmentCapabilities(ctx.identity.role) });
  } catch (error) {
    return jobErrorResponse(error);
  }
}

/** PUT { defaultWeights?, aiAnalysisMode?, prescreenMinScore?, linkedinField? } */
export async function PUT(request: Request) {
  try {
    const ctx = await getRecruitmentContext(PERMISSIONS.RECRUITMENT_MANAGE);
    if ("error" in ctx) return ctx.error;

    const body = await request.json().catch(() => null);
    const parsed = validateSettingsInput(body);
    if (!parsed.ok) return NextResponse.json({ error: parsed.errors[0], errors: parsed.errors }, { status: 400 });

    await new SettingsManager(ctx.admin).save(ctx.organizationId, ctx.user.id, parsed.value);
    return NextResponse.json({ success: true });
  } catch (error) {
    return jobErrorResponse(error);
  }
}