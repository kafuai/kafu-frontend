import "server-only";
import { createHmac, randomUUID } from "node:crypto";
import { NextResponse, after } from "next/server";

import { createSupabaseAdminClient } from "@/lib/supabase-auth/admin";
import { RecruitmentAIService } from "@/src/enterprise/business/recruitment/ai/RecruitmentAIService";
import { loadPublicJob } from "@/src/enterprise/business/recruitment/core/publicCareers";
import {
  CvValidationError,
  buildCvPath,
  removeCv,
  uploadCv,
  validateCvFile,
} from "@/src/enterprise/business/recruitment/utils/cvStorage";
import { CvTextError, extractCvText } from "@/src/enterprise/business/recruitment/utils/cvText";
import {
  validateApplicant,
  validateScreeningAnswers,
  type Lang,
  type ScreeningQuestion,
} from "@/src/enterprise/business/recruitment/utils/jobValidation";
import { prescreenSkills, shouldAutoAnalyze } from "@/src/enterprise/business/recruitment/utils/matchingScore";

export const runtime = "nodejs"; // PDF text extraction needs Node APIs
export const maxDuration = 60; // also covers the background AI analysis started with after()

const MAX_PER_IP_PER_HOUR = 5;
const MAX_PER_JOB_PER_HOUR = 100;

type RouteContext = { params: Promise<{ orgSlug: string; jobSlug: string }> };

const MSG = {
  notFound: { en: "This job is no longer accepting applications.", ar: "هذه الوظيفة لم تعد تستقبل طلبات." },
  badRequest: { en: "Invalid application.", ar: "طلب غير صالح." },
  tooMany: { en: "Too many applications. Please try again later.", ar: "محاولات كثيرة. حاول لاحقًا." },
  duplicate: { en: "You have already applied to this job.", ar: "لقد تقدمت لهذه الوظيفة مسبقًا." },
  unreadable: {
    en: "We could not read your CV. Please upload a valid PDF (up to 15 pages).",
    ar: "تعذرت قراءة السيرة الذاتية. ارفع ملف PDF صالحًا (حتى 15 صفحة).",
  },
  failed: { en: "Something went wrong. Please try again.", ar: "حدث خطأ. حاول مرة أخرى." },
} as const;

const reply = (lang: Lang, key: keyof typeof MSG, status: number) =>
  NextResponse.json({ error: MSG[key][lang] }, { status });

/** Salted hash of the caller IP, used ONLY for rate limiting. Null when no IP is available. */
function hashIp(request: Request): string | null {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    "";
  if (!ip) return null;
  const secret = process.env.RECRUITMENT_IP_HASH_SECRET ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!secret) return null;
  return createHmac("sha256", secret).update(ip).digest("hex");
}

/**
 * PUBLIC (no login). multipart/form-data:
 *   fullName, email, phone, linkedin?, cv (PDF), answers (JSON), website (honeypot - must stay empty)
 * Responds with { success: true } only: no ids, no AI data, nothing internal.
 */
export async function POST(request: Request, context: RouteContext) {
  const { orgSlug, jobSlug } = await context.params;
  const admin = createSupabaseAdminClient();

  const found = await loadPublicJob(admin, orgSlug, jobSlug);
  if (!found) return NextResponse.json({ error: MSG.notFound.en }, { status: 404 });

  const { job } = found;
  const lang: Lang = job.language;
  let cvPath: string | null = null;

  try {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return reply(lang, "badRequest", 400);
    }

    // Honeypot: bots fill hidden fields. Pretend success, store nothing.
    if (String(form.get("website") ?? "").trim() !== "") return NextResponse.json({ success: true });

    /* ---- rate limits (counted from real applications; no extra table) ---- */
    const ipHash = hashIp(request);
    const since = new Date(Date.now() - 60 * 60_000).toISOString();

    if (ipHash) {
      const { count } = await admin
        .from("recruitment_applications")
        .select("id", { count: "exact", head: true })
        .eq("ip_hash", ipHash)
        .gte("submitted_at", since);
      if ((count ?? 0) >= MAX_PER_IP_PER_HOUR) return reply(lang, "tooMany", 429);
    }
    const { count: jobCount } = await admin
      .from("recruitment_applications")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", job.organization_id)
      .eq("job_id", job.id)
      .gte("submitted_at", since);
    if ((jobCount ?? 0) >= MAX_PER_JOB_PER_HOUR) return reply(lang, "tooMany", 429);

    /* ---- validate input ---- */
    const ai = new RecruitmentAIService(admin);
    const settings = await ai.loadSettings(job.organization_id);

    const applicant = validateApplicant(
      {
        fullName: form.get("fullName"),
        email: form.get("email"),
        phone: form.get("phone"),
        linkedin: form.get("linkedin"),
      },
      settings.linkedinField,
      lang,
    );
    if (!applicant.ok) return NextResponse.json({ error: applicant.errors[0], errors: applicant.errors }, { status: 400 });

    let rawAnswers: unknown = [];
    try {
      rawAnswers = JSON.parse(String(form.get("answers") ?? "[]"));
    } catch {
      return reply(lang, "badRequest", 400);
    }
    const answers = validateScreeningAnswers(job.screening_questions as ScreeningQuestion[], rawAnswers, lang);
    if (!answers.ok) return NextResponse.json({ error: answers.errors[0], errors: answers.errors }, { status: 400 });

    /* ---- duplicate (same email, same job) before spending effort on the CV ---- */
    const { data: existing } = await admin
      .from("recruitment_applications")
      .select("id")
      .eq("job_id", job.id)
      .eq("organization_id", job.organization_id)
      .eq("email", applicant.value.email)
      .maybeSingle();
    if (existing) return reply(lang, "duplicate", 409);

    /* ---- CV: validate -> extract text ---- */
    const cv = await validateCvFile(form.get("cv"), lang);

    let cvText: string | null = null;
    try {
      cvText = await extractCvText(cv.buffer);
    } catch (error) {
      // Scanned PDFs (no text) are accepted for HR to read, just not AI-analyzed. Corrupt files are rejected.
      if (!(error instanceof CvTextError) || error.code !== "no_text") return reply(lang, "unreadable", 400);
    }

    /* ---- decide whether the AI runs automatically (cost control) ---- */
    const prescreen = cvText ? prescreenSkills(job.skills ?? [], cvText) : null;
    const aiStatus = !cvText
      ? "failed"
      : shouldAutoAnalyze(settings.aiAnalysisMode, prescreen!, settings.prescreenMinScore)
        ? "pending"
        : "not_requested";

    /* ---- store: CV first (private bucket), then the row ---- */
    const applicationId = randomUUID();
    cvPath = buildCvPath({ organizationId: job.organization_id, jobId: job.id, applicationId });
    await uploadCv(cvPath, cv.buffer);

    const { error: insertError } = await admin.from("recruitment_applications").insert({
      id: applicationId,
      organization_id: job.organization_id,
      company_id: job.company_id,
      job_id: job.id,
      full_name: applicant.value.fullName,
      email: applicant.value.email,
      phone: applicant.value.phone,
      linkedin_url: applicant.value.linkedinUrl,
      screening_answers: answers.value,
      cv_path: cvPath,
      cv_file_name: cv.displayName,
      cv_size_bytes: cv.sizeBytes,
      cv_sha256: cv.sha256,
      cv_text: cvText,
      prescreen_score: prescreen?.score ?? null,
      ai_status: aiStatus,
      ai_error: aiStatus === "failed" ? "no_text" : null,
      ip_hash: ipHash,
    });

    if (insertError) {
      await removeCv(cvPath);
      cvPath = null;
      if (insertError.code === "23505") return reply(lang, "duplicate", 409);
      console.error("Application insert failed:", insertError.code);
      return reply(lang, "failed", 500);
    }
    cvPath = null; // stored successfully

    await admin.from("recruitment_application_events").insert({
      organization_id: job.organization_id,
      company_id: job.company_id,
      application_id: applicationId,
      actor_id: null,
      event_type: "submitted",
      to_status: "new",
    });

    /* ---- AI analysis runs AFTER the response, so the applicant never waits for it ---- */
    if (aiStatus === "pending") {
      after(async () => {
        try {
          await ai.analyzeApplication({ organizationId: job.organization_id, applicationId });
        } catch (error) {
          console.error("Background analysis failed:", error instanceof Error ? error.name : "unknown");
        }
      });
    }

    return NextResponse.json({ success: true }, { status: 201 });
  } catch (error) {
    if (cvPath) await removeCv(cvPath);
    if (error instanceof CvValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("Application failed:", error instanceof Error ? error.name : "unknown");
    return reply(lang, "failed", 500);
  }
}