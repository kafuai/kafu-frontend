"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Eye, Loader2, Plus, Rocket, Save, Sparkles, Trash2, X } from "lucide-react";

import { useLocalization } from "@/components/localization/LocalizationContext";
import { api, Banner } from "@/components/attendance/shared";
import JobPostingView from "./JobPostingView";
import {
  DEFAULT_WEIGHTS,
  EMPLOYMENT_LABELS,
  EMPLOYMENT_TYPES,
  QUESTION_TYPES,
  QUESTION_TYPE_LABELS,
  STATUS_LABELS,
  WORKPLACE_LABELS,
  WORKPLACE_TYPES,
  toDateInput,
  type JobRecord,
  type JobStatus,
  type Lang,
  type PublicJobView,
  type Question,
  type QuestionType,
  type Weights,
} from "./jobShared";

type QuestionDraft = {
  id: string;
  type: QuestionType;
  label: string;
  required: boolean;
  optionsText: string;
};

type FormState = {
  title: string;
  language: Lang;
  departmentId: string;
  location: string;
  employmentType: string;
  workplaceType: string;
  positions: string;
  salaryMin: string;
  salaryMax: string;
  salaryCurrency: string;
  expiresAt: string;
  description: string;
  responsibilities: string;
  requirements: string;
  qualifications: string;
  skills: string[];
  questions: QuestionDraft[];
  weights: Weights;
};

type AssistantAction =
  | "generate_job"
  | "improve_description"
  | "suggest_skills"
  | "suggest_requirements"
  | "suggest_screening_questions";

type AssistantDraft = {
  title?: string;
  description?: string;
  responsibilities?: string;
  requirements?: string;
  qualifications?: string;
  skills?: string[];
  screeningQuestions?: Question[];
};

const MAX_QUESTIONS = 15;

const inputCls =
  "mt-1.5 block h-11 w-full rounded-xl border border-[var(--border-default)] bg-[var(--background)] px-3 text-sm font-bold text-[var(--text-primary)] outline-none transition placeholder:text-[var(--text-muted)] focus:border-[var(--brand-primary)] focus:bg-[var(--surface)]";
const areaCls =
  "mt-1.5 block w-full rounded-xl border border-[var(--border-default)] bg-[var(--background)] px-3 py-2.5 text-sm font-medium leading-7 text-[var(--text-primary)] outline-none transition placeholder:text-[var(--text-muted)] focus:border-[var(--brand-primary)] focus:bg-[var(--surface)]";
const primaryBtn =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] px-5 text-sm font-black text-white shadow-sm transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50";
const ghostBtn =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface)] px-4 text-sm font-black text-[var(--text-secondary)] transition hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)] disabled:cursor-not-allowed disabled:opacity-50";
const cardCls =
  "overflow-hidden rounded-[24px] border border-[var(--border-default)] bg-[var(--surface)] shadow-[var(--shadow-small)]";
const cardHead =
  "border-b border-[var(--border-default)] bg-[var(--surface-muted)] px-5 py-4 text-sm font-black";

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block text-xs font-black text-[var(--text-secondary)]">
      {label}
      {children}
      {hint && <span className="mt-1 block text-[11px] font-bold text-[var(--text-muted)]">{hint}</span>}
    </label>
  );
}

function emptyForm(language: Lang): FormState {
  return {
    title: "",
    language,
    departmentId: "",
    location: "",
    employmentType: "full_time",
    workplaceType: "onsite",
    positions: "1",
    salaryMin: "",
    salaryMax: "",
    salaryCurrency: "SAR",
    expiresAt: "",
    description: "",
    responsibilities: "",
    requirements: "",
    qualifications: "",
    skills: [],
    questions: [],
    weights: { ...DEFAULT_WEIGHTS },
  };
}

const toDraft = (q: Question): QuestionDraft => ({
  id: q.id,
  type: q.type,
  label: q.label,
  required: q.required,
  optionsText: (q.options ?? []).join("\n"),
});

const toQuestion = (q: QuestionDraft): Question => ({
  id: q.id,
  type: q.type,
  label: q.label.trim(),
  required: q.required,
  ...(q.type === "single_choice"
    ? { options: q.optionsText.split("\n").map((o) => o.trim()).filter(Boolean) }
    : {}),
});

function fromRecord(job: JobRecord): FormState {
  return {
    title: job.title,
    language: job.language,
    departmentId: job.department_id ?? "",
    location: job.location ?? "",
    employmentType: job.employment_type,
    workplaceType: job.workplace_type,
    positions: String(job.positions),
    salaryMin: job.salary_min == null ? "" : String(job.salary_min),
    salaryMax: job.salary_max == null ? "" : String(job.salary_max),
    salaryCurrency: job.salary_currency,
    expiresAt: toDateInput(job.expires_at),
    description: job.description,
    responsibilities: job.responsibilities,
    requirements: job.requirements,
    qualifications: job.qualifications,
    skills: job.skills ?? [],
    questions: (job.screening_questions ?? []).map(toDraft),
    weights: {
      skills: job.weight_skills,
      experience: job.weight_experience,
      education: job.weight_education,
      requirements: job.weight_requirements,
    },
  };
}

const newId = () => `q${Math.random().toString(36).slice(2, 10)}`;

export default function JobForm({ mode, jobId: initialJobId }: { mode: "create" | "edit"; jobId?: string }) {
  const { locale } = useLocalization();
  const ar = locale === "ar";
  const uiLang: Lang = ar ? "ar" : "en";
  const t = (a: string, e: string) => (ar ? a : e);
  const router = useRouter();

  const [form, setForm] = useState<FormState>(() => emptyForm(uiLang));
  const [jobId, setJobId] = useState<string | undefined>(initialJobId);
  const [status, setStatus] = useState<JobStatus>("draft");
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(mode === "edit");
  const [loadError, setLoadError] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState<"" | "save" | "publish">("");
  

  const [skillInput, setSkillInput] = useState("");
  const [prompt, setPrompt] = useState("");
  const [aiBusy, setAiBusy] = useState<"" | AssistantAction>("");
  const [draft, setDraft] = useState<{ action: AssistantAction; data: AssistantDraft } | null>(null);
  const [preview, setPreview] = useState(false);
  const [orgWeights, setOrgWeights] = useState<Weights>({ ...DEFAULT_WEIGHTS });

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));

  useEffect(() => {
    let active = true;
    (async () => {
      const departmentsRequest = api("/api/departments").catch(() => ({ data: [] }));
      try {
        if (mode === "edit" && initialJobId) {
          const result = await api(`/api/recruitment/jobs/${initialJobId}`);
          if (!active) return;
          setForm(fromRecord(result.data as JobRecord));
          setStatus((result.data as JobRecord).status);
        } else {
          // New jobs start from the organization's default weights (Recruitment Settings).
          const settings = await api("/api/recruitment/settings").catch(() => null);
          const w = settings?.data?.defaultWeights as Weights | undefined;
          if (active && w) {
            setForm((f) => ({ ...f, weights: w }));
            setOrgWeights(w);
          }
        }
      } catch (e) {
        if (active) setLoadError(e instanceof Error ? e.message : t("تعذر تحميل الوظيفة.", "Unable to load the job."));
      }
      const d = await departmentsRequest;
      if (active) {
        setDepartments((d.data ?? []) as { id: string; name: string }[]);
        setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const weightsTotal = form.weights.skills + form.weights.experience + form.weights.education + form.weights.requirements;

  const previewJob = useMemo<PublicJobView>(
    () => ({
      title: form.title || t("(بدون عنوان)", "(Untitled)"),
      organizationName: "",
      language: form.language,
      description: form.description,
      responsibilities: form.responsibilities,
      requirements: form.requirements,
      qualifications: form.qualifications,
      skills: form.skills,
      location: form.location || null,
      employmentType: form.employmentType,
      workplaceType: form.workplaceType,
      expiresAt: form.expiresAt ? `${form.expiresAt}T23:59:59+03:00` : null,
      linkedinField: "optional",
      screeningQuestions: form.questions.map(toQuestion),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [form, ar],
  );

  /* ------------------------------- skills ------------------------------- */

  function addSkills(raw: string) {
    const incoming = raw.split(/[,،\n]/).map((s) => s.trim()).filter(Boolean);
    if (incoming.length === 0) return;
    setForm((f) => {
      const seen = new Set(f.skills.map((s) => s.toLowerCase()));
      const next = [...f.skills];
      for (const skill of incoming) {
        if (next.length >= 40) break;
        if (!seen.has(skill.toLowerCase())) {
          seen.add(skill.toLowerCase());
          next.push(skill.slice(0, 60));
        }
      }
      return { ...f, skills: next };
    });
    setSkillInput("");
  }

  /* ----------------------------- questions ----------------------------- */

  const patchQuestion = (id: string, patch: Partial<QuestionDraft>) =>
    set("questions", form.questions.map((q) => (q.id === id ? { ...q, ...patch } : q)));

  /* ----------------------------- AI assistant ----------------------------- */

  async function runAssistant(action: AssistantAction) {
    setAiBusy(action);
    setMsg(null);
    try {
      const result = await api("/api/recruitment/ai/job-assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          language: form.language,
          prompt,
          job: {
            title: form.title,
            description: form.description,
            responsibilities: form.responsibilities,
            requirements: form.requirements,
            qualifications: form.qualifications,
            skills: form.skills,
          },
        }),
      });
      setDraft({ action, data: result.data as AssistantDraft });
    } catch (e) {
      setMsg({ kind: "error", text: e instanceof Error ? e.message : t("تعذر تشغيل المساعد.", "The assistant failed.") });
    } finally {
      setAiBusy("");
    }
  }

  function applyDraft() {
    if (!draft) return;
    const d = draft.data;
    setForm((f) => {
      const seen = new Set(f.skills.map((s) => s.toLowerCase()));
      const mergedSkills = [...f.skills, ...(d.skills ?? []).filter((s) => !seen.has(s.toLowerCase()))].slice(0, 40);
      const room = Math.max(0, MAX_QUESTIONS - f.questions.length);
      return {
        ...f,
        title: f.title.trim() ? f.title : (d.title ?? f.title),
        description: d.description ?? f.description,
        responsibilities: d.responsibilities ?? f.responsibilities,
        requirements: d.requirements ?? f.requirements,
        qualifications: d.qualifications ?? f.qualifications,
        skills: mergedSkills,
        questions: [...f.questions, ...(d.screeningQuestions ?? []).slice(0, room).map(toDraft)],
      };
    });
    setDraft(null);
    setMsg({ kind: "ok", text: t("تم تطبيق المسودة. راجعها وعدّلها قبل الحفظ.", "Draft applied. Review and edit it before saving.") });
  }

  /* ------------------------------- saving ------------------------------- */

  function clientError(): string {
    if (!form.title.trim()) return t("عنوان الوظيفة مطلوب.", "Job title is required.");
    if (weightsTotal !== 100) return t("مجموع أوزان المطابقة يجب أن يساوي 100%.", "Matching weights must add up to 100%.");
    const min = form.salaryMin === "" ? null : Number(form.salaryMin);
    const max = form.salaryMax === "" ? null : Number(form.salaryMax);
    if (min !== null && max !== null && max < min) return t("الحد الأعلى للراتب أقل من الأدنى.", "Maximum salary is lower than the minimum.");
    for (const q of form.questions) {
      if (!q.label.trim()) return t("كل سؤال يحتاج إلى نص.", "Every question needs text.");
      if (q.type === "single_choice" && q.optionsText.split("\n").filter((o) => o.trim()).length < 2) {
        return t("سؤال الاختيار الواحد يحتاج خيارين على الأقل.", "A single-choice question needs at least two options.");
      }
    }
    return "";
  }

  function payload() {
    return {
      title: form.title.trim(),
      language: form.language,
      departmentId: form.departmentId || null,
      location: form.location.trim() || null,
      employmentType: form.employmentType,
      workplaceType: form.workplaceType,
      positions: Number(form.positions) || 1,
      salaryMin: form.salaryMin === "" ? null : Number(form.salaryMin),
      salaryMax: form.salaryMax === "" ? null : Number(form.salaryMax),
      salaryCurrency: form.salaryCurrency || "SAR",
      expiresAt: form.expiresAt || null,
      description: form.description,
      responsibilities: form.responsibilities,
      requirements: form.requirements,
      qualifications: form.qualifications,
      skills: form.skills,
      screeningQuestions: form.questions.map(toQuestion),
      weights: form.weights,
    };
  }

  /** Creates the draft the first time, updates it afterwards. Returns the job id, or null on failure. */
  async function save(): Promise<string | null> {
    const problem = clientError();
    if (problem) {
      setMsg({ kind: "error", text: problem });
      return null;
    }
    try {
      const options = { headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload()) };
      const result = jobId
        ? await api(`/api/recruitment/jobs/${jobId}`, { method: "PATCH", ...options })
        : await api("/api/recruitment/jobs", { method: "POST", ...options });
      const saved = result.data as JobRecord;
      setJobId(saved.id);
      setStatus(saved.status);
      return saved.id;
    } catch (e) {
      setMsg({ kind: "error", text: e instanceof Error ? e.message : t("تعذر الحفظ.", "Unable to save.") });
      return null;
    }
  }

  async function onSave() {
    setBusy("save");
    setMsg(null);
    const id = await save();
    setBusy("");
    if (id) router.push("/recruitment/jobs");
  }

  async function onPublish() {
    setBusy("publish");
    setMsg(null);
    const id = await save();
    if (!id) return setBusy("");
    try {
      await api(`/api/recruitment/jobs/${id}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "publish" }),
      });
      router.push("/recruitment/jobs");
    } catch (e) {
      setMsg({
        kind: "error",
        text:
          t("حُفظت الوظيفة كمسودة، لكن تعذر النشر: ", "Saved as a draft, but publishing failed: ") +
          (e instanceof Error ? e.message : ""),
      });
      setBusy("");
    }
  }

  /* -------------------------------- render -------------------------------- */

  const BackIcon = ar ? ArrowRight : ArrowLeft;
  const canPublish = status === "draft";
  const aiActions: { action: AssistantAction; label: string }[] = [
    { action: "improve_description", label: t("تحسين الوصف", "Improve description") },
    { action: "suggest_skills", label: t("اقتراح مهارات", "Suggest skills") },
    { action: "suggest_requirements", label: t("اقتراح متطلبات", "Suggest requirements") },
    { action: "suggest_screening_questions", label: t("اقتراح أسئلة فرز", "Suggest screening questions") },
  ];

  if (loading) {
    return (
      <main className="flex min-h-[calc(100vh-76px)] items-center justify-center bg-[var(--background)] text-[var(--brand-primary)]">
        <Loader2 className="h-8 w-8 animate-spin" />
      </main>
    );
  }

  if (loadError) {
    return (
      <main dir={ar ? "rtl" : "ltr"} className="min-h-[calc(100vh-76px)] bg-[var(--background)] px-4 py-8">
        <div className="mx-auto max-w-xl space-y-4">
          <Banner kind="error">{loadError}</Banner>
          <Link href="/recruitment/jobs" className={ghostBtn}>
            <BackIcon size={16} />
            {t("العودة للوظائف", "Back to jobs")}
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main
      dir={ar ? "rtl" : "ltr"}
      className="min-h-[calc(100vh-76px)] bg-[var(--background)] px-4 py-5 text-start text-[var(--text-primary)] sm:px-6 lg:px-8"
    >
      <div className="mx-auto max-w-5xl space-y-5">
        <section className="relative overflow-hidden rounded-[28px] border border-[var(--border-default)] bg-[var(--surface)] shadow-[var(--shadow-small)]">
          <div className="absolute inset-y-0 start-0 w-1 bg-[var(--brand-primary)]" />
          <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-6 md:px-8">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-[var(--border-default)] bg-[var(--brand-subtle)] px-3 py-1.5 text-[11px] font-black text-[var(--brand-primary)]">
                  RECRUITMENT
                </span>
                {jobId && (
                  <span className="rounded-full bg-[var(--surface-muted)] px-3 py-1.5 text-[11px] font-black text-[var(--text-secondary)]">
                    {STATUS_LABELS[uiLang][status]}
                  </span>
                )}
              </div>
              <h1 className="mt-3 text-2xl font-black tracking-tight md:text-3xl">
                {jobId ? t("تعديل الوظيفة", "Edit job") : t("إنشاء وظيفة", "Create job")}
              </h1>
            </div>
            <Link href="/recruitment/jobs" className={ghostBtn}>
              <BackIcon size={16} />
              {t("العودة للوظائف", "Back to jobs")}
            </Link>
          </div>
        </section>

        {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}

        {/* ---------------------------- AI assistant ---------------------------- */}
        <section className={cardCls}>
          <div className={`${cardHead} flex items-center gap-2`}>
            <Sparkles size={16} className="text-[var(--brand-primary)]" />
            {t("مساعد الوظائف بالذكاء الاصطناعي", "AI Job Assistant")}
          </div>
          <div className="space-y-4 p-5">
            <div className="grid gap-4 sm:grid-cols-[220px_minmax(0,1fr)]">
              <Field label={t("لغة الوصف الوظيفي", "Job posting language")} hint={t("بغض النظر عن لغة طلبك.", "Regardless of the language you write in.")}>
                <select value={form.language} onChange={(e) => set("language", e.target.value as Lang)} className={inputCls}>
                  <option value="ar">العربية</option>
                  <option value="en">English</option>
                </select>
              </Field>
              <Field label={t("صف الوظيفة التي تحتاجها", "Describe the role you need")}>
                <textarea
                  rows={3}
                  maxLength={2000}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder={t(
                    "مثال: محاسب أول بخبرة 5 سنوات، يعرف الأنظمة الضريبية السعودية وأنظمة ERP والتقارير المالية.",
                    "e.g. Senior accountant with 5 years of experience, Saudi tax regulations, ERP systems and financial reporting.",
                  )}
                  className={areaCls}
                />
              </Field>
            </div>

            <div className="flex flex-wrap gap-2">
              <button type="button" className={primaryBtn} disabled={aiBusy !== ""} onClick={() => void runAssistant("generate_job")}>
                {aiBusy === "generate_job" ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                {t("إنشاء الوظيفة", "Generate job")}
              </button>
              {aiActions.map(({ action, label }) => (
                <button key={action} type="button" className={ghostBtn} disabled={aiBusy !== ""} onClick={() => void runAssistant(action)}>
                  {aiBusy === action && <Loader2 size={16} className="animate-spin" />}
                  {label}
                </button>
              ))}
            </div>
            <p className="text-[11px] font-bold text-[var(--text-muted)]">
              {t(
                "يُنشئ المساعد مسودة قابلة للتعديل فقط ولا ينشر شيئًا. راجع المحتوى دائمًا قبل النشر.",
                "The assistant only creates an editable draft and never publishes. Always review the content before publishing.",
              )}
            </p>

            {draft && (
              <div className="space-y-3 rounded-2xl border border-[var(--brand-primary)] bg-[var(--brand-subtle)] p-4">
                <p className="text-xs font-black text-[var(--brand-primary)]">{t("مسودة المساعد", "ASSISTANT DRAFT")}</p>
                <div className="max-h-72 space-y-3 overflow-y-auto text-sm">
                  {draft.data.title && <p className="font-black">{draft.data.title}</p>}
                  {(
                    [
                      ["description", t("الوصف", "Description")],
                      ["responsibilities", t("المسؤوليات", "Responsibilities")],
                      ["requirements", t("المتطلبات", "Requirements")],
                      ["qualifications", t("المؤهلات", "Qualifications")],
                    ] as const
                  ).map(([key, label]) =>
                    draft.data[key] ? (
                      <div key={key}>
                        <p className="text-[11px] font-black text-[var(--text-muted)]">{label}</p>
                        <p className="mt-1 whitespace-pre-line leading-7 text-[var(--text-secondary)]">{draft.data[key]}</p>
                      </div>
                    ) : null,
                  )}
                  {draft.data.skills && (
                    <div className="flex flex-wrap gap-1.5">
                      {draft.data.skills.map((s) => (
                        <span key={s} className="rounded-full bg-[var(--surface)] px-2.5 py-1 text-xs font-black text-[var(--brand-primary)]">
                          {s}
                        </span>
                      ))}
                    </div>
                  )}
                  {draft.data.screeningQuestions && (
                    <ol className="list-decimal space-y-1 ps-5 text-[var(--text-secondary)]">
                      {draft.data.screeningQuestions.map((q) => (
                        <li key={q.id}>
                          {q.label} <span className="text-xs">({QUESTION_TYPE_LABELS[uiLang][q.type]})</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
                <p className="text-[11px] font-bold text-[var(--text-secondary)]">
                  {draft.action === "suggest_skills" || draft.action === "suggest_screening_questions"
                    ? t("سيُضاف إلى ما لديك.", "It will be added to what you already have.")
                    : t("سيستبدل النص الحالي في هذه الحقول.", "It will replace the current text in these fields.")}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={primaryBtn} onClick={applyDraft}>
                    {t("تطبيق على النموذج", "Apply to form")}
                  </button>
                  <button type="button" className={ghostBtn} onClick={() => setDraft(null)}>
                    {t("تجاهل", "Discard")}
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* ---------------------------- Job information ---------------------------- */}
        <section className={cardCls}>
          <div className={cardHead}>{t("معلومات الوظيفة", "Job information")}</div>
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Field label={t("المسمى الوظيفي", "Job title")}>
                <input value={form.title} maxLength={200} onChange={(e) => set("title", e.target.value)} className={inputCls} />
              </Field>
            </div>
            <Field label={t("القسم", "Department")}>
              <select value={form.departmentId} onChange={(e) => set("departmentId", e.target.value)} className={inputCls}>
                <option value="">{t("بدون قسم", "No department")}</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("الموقع", "Location")}>
              <input value={form.location} maxLength={120} onChange={(e) => set("location", e.target.value)} className={inputCls} />
            </Field>
            <Field label={t("نوع التوظيف", "Employment type")}>
              <select value={form.employmentType} onChange={(e) => set("employmentType", e.target.value)} className={inputCls}>
                {EMPLOYMENT_TYPES.map((v) => (
                  <option key={v} value={v}>
                    {EMPLOYMENT_LABELS[uiLang][v]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("مكان العمل", "Workplace type")}>
              <select value={form.workplaceType} onChange={(e) => set("workplaceType", e.target.value)} className={inputCls}>
                {WORKPLACE_TYPES.map((v) => (
                  <option key={v} value={v}>
                    {WORKPLACE_LABELS[uiLang][v]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("عدد الشواغر", "Number of positions")}>
              <input type="number" min={1} max={1000} dir="ltr" value={form.positions} onChange={(e) => set("positions", e.target.value)} className={inputCls} />
            </Field>
            <Field label={t("آخر موعد للتقديم", "Expiration date")} hint={t("اختياري", "Optional")}>
              <input type="date" dir="ltr" value={form.expiresAt} onChange={(e) => set("expiresAt", e.target.value)} className={inputCls} />
            </Field>
            <Field label={t("الحد الأدنى للراتب", "Minimum salary")} hint={t("اختياري، لا يظهر للمتقدمين", "Optional, not shown to applicants")}>
              <input type="number" min={0} dir="ltr" value={form.salaryMin} onChange={(e) => set("salaryMin", e.target.value)} className={inputCls} />
            </Field>
            <Field label={t("الحد الأعلى للراتب", "Maximum salary")}>
              <input type="number" min={0} dir="ltr" value={form.salaryMax} onChange={(e) => set("salaryMax", e.target.value)} className={inputCls} />
            </Field>
          </div>
        </section>

        {/* ---------------------------- Description ---------------------------- */}
        <section className={cardCls}>
          <div className={cardHead}>{t("الوصف الوظيفي", "Job description")}</div>
          <div className="space-y-4 p-5">
            <Field label={t("نبذة عن الوظيفة", "Description")}>
              <textarea rows={5} value={form.description} onChange={(e) => set("description", e.target.value)} className={areaCls} />
            </Field>
            <Field label={t("المسؤوليات", "Responsibilities")} hint={t("سطر لكل بند، ابدأه بـ -", 'One item per line, start it with "- "')}>
              <textarea rows={6} value={form.responsibilities} onChange={(e) => set("responsibilities", e.target.value)} className={areaCls} />
            </Field>
            <Field label={t("المتطلبات", "Requirements")}>
              <textarea rows={6} value={form.requirements} onChange={(e) => set("requirements", e.target.value)} className={areaCls} />
            </Field>
            <Field label={t("المؤهلات", "Qualifications")}>
              <textarea rows={4} value={form.qualifications} onChange={(e) => set("qualifications", e.target.value)} className={areaCls} />
            </Field>

            <div>
              <p className="text-xs font-black text-[var(--text-secondary)]">{t("المهارات", "Skills")}</p>
              <p className="mt-1 text-[11px] font-bold text-[var(--text-muted)]">
                {t("تُستخدم في المطابقة بالذكاء الاصطناعي. اضغط Enter أو فاصلة للإضافة.", "Used for AI matching. Press Enter or comma to add.")}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {form.skills.map((skill) => (
                  <span key={skill} className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--brand-subtle)] py-1 pe-1.5 ps-3 text-xs font-black text-[var(--brand-primary)]">
                    {skill}
                    <button
                      type="button"
                      aria-label={t("إزالة", "Remove")}
                      onClick={() => set("skills", form.skills.filter((s) => s !== skill))}
                      className="flex h-5 w-5 items-center justify-center rounded-full hover:bg-[var(--surface)]"
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
              </div>
              <input
                value={skillInput}
                onChange={(e) => {
                  if (/[,،]$/.test(e.target.value)) addSkills(e.target.value);
                  else setSkillInput(e.target.value);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addSkills(skillInput);
                  }
                }}
                onBlur={() => addSkills(skillInput)}
                placeholder={t("أضف مهارة...", "Add a skill...")}
                className={inputCls}
              />
            </div>
          </div>
        </section>

        {/* ---------------------------- Screening questions ---------------------------- */}
        <section className={cardCls}>
          <div className={`${cardHead} flex items-center justify-between gap-3`}>
            <span>{t("أسئلة الفرز", "Screening questions")}</span>
            <span className="text-[11px] font-bold text-[var(--text-muted)]">
              {form.questions.length} / {MAX_QUESTIONS}
            </span>
          </div>
          <div className="space-y-3 p-5">
            {form.questions.map((q, index) => (
              <div key={q.id} className="space-y-3 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-muted)] p-4">
                <div className="grid gap-3 sm:grid-cols-[180px_minmax(0,1fr)]">
                  <Field label={t("النوع", "Type")}>
                    <select value={q.type} onChange={(e) => patchQuestion(q.id, { type: e.target.value as QuestionType })} className={inputCls}>
                      {QUESTION_TYPES.map((type) => (
                        <option key={type} value={type}>
                          {QUESTION_TYPE_LABELS[uiLang][type]}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label={`${t("السؤال", "Question")} ${index + 1}`}>
                    <input value={q.label} maxLength={300} onChange={(e) => patchQuestion(q.id, { label: e.target.value })} className={inputCls} />
                  </Field>
                </div>
                {q.type === "single_choice" && (
                  <Field label={t("الخيارات", "Options")} hint={t("خيار في كل سطر", "One option per line")}>
                    <textarea rows={3} value={q.optionsText} onChange={(e) => patchQuestion(q.id, { optionsText: e.target.value })} className={areaCls} />
                  </Field>
                )}
                <div className="flex items-center justify-between gap-3">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-[var(--text-secondary)]">
                    <input type="checkbox" className="h-4 w-4 accent-[var(--brand-primary)]" checked={q.required} onChange={(e) => patchQuestion(q.id, { required: e.target.checked })} />
                    {t("إلزامي", "Required")}
                  </label>
                  <button
                    type="button"
                    aria-label={t("حذف السؤال", "Remove question")}
                    onClick={() => set("questions", form.questions.filter((x) => x.id !== q.id))}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--surface)] text-[var(--text-secondary)] hover:border-red-300 hover:text-[var(--critical)]"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
            <button
              type="button"
              className={ghostBtn}
              disabled={form.questions.length >= MAX_QUESTIONS}
              onClick={() => set("questions", [...form.questions, { id: newId(), type: "text", label: "", required: false, optionsText: "" }])}
            >
              <Plus size={16} />
              {t("إضافة سؤال", "Add question")}
            </button>
          </div>
        </section>

        {/* ---------------------------- Matching weights ---------------------------- */}
        <section className={cardCls}>
          <div className={`${cardHead} flex items-center justify-between gap-3`}>
            <span>{t("أوزان المطابقة بالذكاء الاصطناعي", "AI matching weights")}</span>
            <span className={`rounded-full px-2.5 py-1 text-[11px] font-black ${weightsTotal === 100 ? "bg-[var(--success-background)] text-[var(--success)]" : "bg-[var(--critical-background)] text-[var(--critical)]"}`}>
              {weightsTotal}%
            </span>
          </div>
          <div className="space-y-3 p-5">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {(
                [
                  ["skills", t("المهارات", "Skills")],
                  ["experience", t("الخبرة", "Experience")],
                  ["education", t("التعليم", "Education")],
                  ["requirements", t("متطلبات الوظيفة", "Job requirements")],
                ] as const
              ).map(([key, label]) => (
                <Field key={key} label={`${label} (%)`}>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    dir="ltr"
                    value={form.weights[key]}
                    onChange={(e) => set("weights", { ...form.weights, [key]: Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0))) })}
                    className={inputCls}
                  />
                </Field>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className={ghostBtn} onClick={() => set("weights", { ...orgWeights })}>
                {t("استعادة الافتراضي", "Reset to default")}
              </button>
              <p className="text-[11px] font-bold text-[var(--text-muted)]">
                {t("يجب أن يكون المجموع 100%. تقيّم الذكاء الاصطناعي كل معيار، والنتيجة النهائية تُحسب في الخادم بهذه الأوزان.", "The total must be 100%. The AI scores each criterion and the final score is computed on the server with these weights.")}
              </p>
            </div>
          </div>
        </section>

        {/* ---------------------------- Actions ---------------------------- */}
        <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-end gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--surface)]/95 p-4 shadow-[var(--shadow-small)] backdrop-blur">
          <button type="button" className={ghostBtn} onClick={() => setPreview(true)}>
            <Eye size={16} />
            {t("معاينة", "Preview")}
          </button>
          <button type="button" className={ghostBtn} disabled={busy !== ""} onClick={() => void onSave()}>
            {busy === "save" ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
            {canPublish ? t("حفظ كمسودة", "Save draft") : t("حفظ التغييرات", "Save changes")}
          </button>
          {canPublish && (
            <button type="button" className={primaryBtn} disabled={busy !== ""} onClick={() => void onPublish()}>
              {busy === "publish" ? <Loader2 size={16} className="animate-spin" /> : <Rocket size={16} />}
              {t("نشر", "Publish")}
            </button>
          )}
        </div>
      </div>

      {preview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-[2px] sm:p-6"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setPreview(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            dir={form.language === "ar" ? "rtl" : "ltr"}
            className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-[28px] border border-[var(--border-default)] bg-[var(--surface)] shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3 border-b border-[var(--border-default)] bg-[var(--brand-subtle)] px-6 py-4">
              <p className="text-xs font-black text-[var(--brand-primary)]">{t("معاينة كما يراها المتقدم", "PREVIEW AS APPLICANTS SEE IT")}</p>
              <button
                type="button"
                aria-label={t("إغلاق", "Close")}
                onClick={() => setPreview(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-default)] bg-[var(--surface)] text-[var(--text-secondary)] hover:border-[var(--brand-primary)]"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-6 md:p-8">
              <JobPostingView job={previewJob} showQuestions />
            </div>
          </section>
        </div>
      )}
    </main>
  );
}