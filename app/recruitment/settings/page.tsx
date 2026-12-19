"use client";

import { useEffect, useState } from "react";
import { Loader2, Save } from "lucide-react";

import { useLocalization } from "@/components/localization/LocalizationContext";
import { api, Banner } from "@/components/attendance/shared";
import { DEFAULT_WEIGHTS, type Weights } from "@/components/recruitment/jobShared";

type AiMode = "manual" | "auto_prescreened" | "auto_all";
type Linkedin = "hidden" | "optional" | "required";

type SettingsData = {
  defaultWeights: Weights;
  aiAnalysisMode: AiMode;
  prescreenMinScore: number;
  linkedinField: Linkedin;
};

const cardCls = "overflow-hidden rounded-[24px] border border-[var(--border-default)] bg-[var(--surface)] shadow-[var(--shadow-small)]";
const cardHead = "border-b border-[var(--border-default)] bg-[var(--surface-muted)] px-5 py-4 text-sm font-black";
const inputCls =
  "mt-1.5 block h-11 w-full rounded-xl border border-[var(--border-default)] bg-[var(--background)] px-3 text-sm font-bold outline-none focus:border-[var(--brand-primary)]";

export default function RecruitmentSettingsPage() {
  const { locale } = useLocalization();
  const ar = locale === "ar";
  const t = (a: string, e: string) => (ar ? a : e);

  const [form, setForm] = useState<SettingsData | null>(null);
  const [quota, setQuota] = useState<{ limit: number; used: number; remaining: number } | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [state, setState] = useState<"loading" | "loaded" | "error">("loading");
  const [error, setError] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api("/api/recruitment/settings")
      .then((r) => {
        setForm(r.data as SettingsData);
        setQuota(r.quota);
        setCanManage(Boolean(r.can?.manage));
        setState("loaded");
      })
      .catch((e) => {
        setError(e instanceof Error ? e.message : t("تعذر تحميل الإعدادات.", "Unable to load settings."));
        setState("error");
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (state === "loading") {
    return <main className="flex min-h-[calc(100vh-76px)] items-center justify-center text-[var(--brand-primary)]"><Loader2 className="h-8 w-8 animate-spin" /></main>;
  }
  if (state === "error" || !form) {
    return <main dir={ar ? "rtl" : "ltr"} className="px-4 py-8"><div className="mx-auto max-w-xl"><Banner kind="error">{error}</Banner></div></main>;
  }

  const weightsTotal = form.defaultWeights.skills + form.defaultWeights.experience + form.defaultWeights.education + form.defaultWeights.requirements;
  const quotaPct = quota && quota.limit > 0 ? Math.min(100, Math.round((quota.used / quota.limit) * 100)) : 0;

  const modes: { value: AiMode; title: string; text: string }[] = [
    {
      value: "auto_prescreened",
      title: t("تلقائي مع فحص مبدئي (موصى به)", "Automatic with pre-screen (recommended)"),
      text: t("يُحلَّل تلقائيًا فقط من تطابق سيرته جزءًا من مهارات الوظيفة. الباقي تحلله يدويًا عند الحاجة. أوفر في التكلفة.", "Only applicants whose CV matches part of the job's skills are analyzed automatically. You can analyze the rest manually. Lowest cost."),
    },
    {
      value: "auto_all",
      title: t("تلقائي لكل المتقدمين", "Automatic for everyone"),
      text: t("يُحلَّل كل طلب فور وصوله. يستهلك الحصة الشهرية أسرع.", "Every application is analyzed as soon as it arrives. Uses the monthly quota faster."),
    },
    {
      value: "manual",
      title: t("يدوي فقط", "Manual only"),
      text: t("لا يُحلَّل أي طلب إلا عندما تضغط «تحليل». أكبر تحكم بالتكلفة.", 'Nothing is analyzed until you press "Analyze". Most control over cost.'),
    },
  ];

  async function save() {
    if (!form) return;
    if (weightsTotal !== 100) return setMsg({ kind: "error", text: t("مجموع الأوزان يجب أن يساوي 100%.", "Weights must add up to 100%.") });
    setSaving(true);
    setMsg(null);
    try {
      await api("/api/recruitment/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      setMsg({ kind: "ok", text: t("تم حفظ الإعدادات. تنطبق على الوظائف الجديدة والتقديمات القادمة.", "Settings saved. They apply to new jobs and upcoming applications.") });
    } catch (e) {
      setMsg({ kind: "error", text: e instanceof Error ? e.message : t("تعذر الحفظ.", "Unable to save.") });
    } finally {
      setSaving(false);
    }
  }

  return (
    <main
      dir={ar ? "rtl" : "ltr"}
      className="min-h-[calc(100vh-76px)] bg-[var(--background)] px-4 py-5 text-start text-[var(--text-primary)] sm:px-6 lg:px-8"
    >
      <div className="mx-auto max-w-4xl space-y-5">
        <section className="relative overflow-hidden rounded-[28px] border border-[var(--border-default)] bg-[var(--surface)] shadow-[var(--shadow-small)]">
          <div className="absolute inset-y-0 start-0 w-1 bg-[var(--brand-primary)]" />
          <div className="px-6 py-6 md:px-8">
            <h1 className="text-2xl font-black tracking-tight md:text-3xl">{t("إعدادات التوظيف", "Recruitment Settings")}</h1>
            <p className="mt-2 text-sm font-bold text-[var(--text-secondary)]">
              {t("إعدادات بسيطة للنسخة الأولى. إعدادات الوظيفة نفسها (الأوزان وأسئلة الفرز) تُعدَّل من صفحة الوظيفة.", "Simple settings for V1. Per-job options (weights, screening questions) are edited on the job itself.")}
            </p>
          </div>
        </section>

        {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
        {!canManage && <Banner kind="info">{t("عرض فقط. ليس لديك صلاحية تعديل الإعدادات.", "View only. You do not have permission to edit settings.")}</Banner>}

        <section className={cardCls}>
          <div className={cardHead}>{t("حصة التحليل الشهرية", "Monthly AI analysis quota")}</div>
          <div className="p-5">
            {quota && (
              <>
                <p className="text-3xl font-black" dir="ltr">{quota.used} / {quota.limit}</p>
                <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-[var(--surface-muted)]">
                  <div className="h-full rounded-full" style={{ width: `${quotaPct}%`, background: quotaPct >= 100 ? "var(--critical)" : quotaPct >= 80 ? "var(--warning)" : "var(--brand-primary)" }} />
                </div>
              </>
            )}
            <p className="mt-3 text-xs font-bold leading-6 text-[var(--text-secondary)]">
              {t("هذا الحد تحدده إدارة المنصة لمؤسستك ولا يمكن تعديله من هنا. للزيادة تواصل مع إدارة المنصة. يبدأ العداد من الصفر أول كل شهر.", "This limit is set for your organization by the platform admin and cannot be changed here. Contact the platform admin to raise it. The counter restarts on the 1st of each month.")}
            </p>
          </div>
        </section>

        <section className={cardCls}>
          <div className={cardHead}>{t("وضع التحليل بالذكاء الاصطناعي", "AI analysis mode")}</div>
          <div className="space-y-3 p-5">
            {modes.map((m) => (
              <label key={m.value} className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition ${form.aiAnalysisMode === m.value ? "border-[var(--brand-primary)] bg-[var(--brand-subtle)]" : "border-[var(--border-default)] bg-[var(--surface-muted)]"}`}>
                <input type="radio" name="mode" disabled={!canManage} className="mt-1 h-4 w-4 accent-[var(--brand-primary)]" checked={form.aiAnalysisMode === m.value} onChange={() => setForm({ ...form, aiAnalysisMode: m.value })} />
                <span>
                  <span className="block text-sm font-black">{m.title}</span>
                  <span className="mt-1 block text-xs font-bold leading-6 text-[var(--text-secondary)]">{m.text}</span>
                </span>
              </label>
            ))}
            {form.aiAnalysisMode === "auto_prescreened" && (
              <label className="block text-xs font-black text-[var(--text-secondary)]">
                {t("حد الفحص المبدئي (% من مهارات الوظيفة المذكورة في السيرة)", "Pre-screen threshold (% of the job's skills mentioned in the CV)")}
                <input type="number" min={0} max={100} dir="ltr" disabled={!canManage} value={form.prescreenMinScore} onChange={(e) => setForm({ ...form, prescreenMinScore: Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0))) })} className={`${inputCls} max-w-[160px]`} />
                <span className="mt-1 block text-[11px] font-bold text-[var(--text-muted)]">
                  {t("الفحص لا يرفض أحدًا: من لم يُحلَّل تلقائيًا تستطيع تحليله يدويًا. ويُتجاوز الفحص إذا اختلفت لغة السيرة عن لغة المهارات.", "The pre-screen never rejects anyone: anyone not analyzed automatically can be analyzed manually. It is skipped when the CV language differs from the skills' language.")}
                </span>
              </label>
            )}
          </div>
        </section>

        <section className={cardCls}>
          <div className={`${cardHead} flex items-center justify-between gap-3`}>
            <span>{t("أوزان المطابقة الافتراضية للوظائف الجديدة", "Default matching weights for new jobs")}</span>
            <span className={`rounded-full px-2.5 py-1 text-[11px] font-black ${weightsTotal === 100 ? "bg-[var(--success-background)] text-[var(--success)]" : "bg-[var(--critical-background)] text-[var(--critical)]"}`}>{weightsTotal}%</span>
          </div>
          <div className="p-5">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {(
                [
                  ["skills", t("المهارات", "Skills")],
                  ["experience", t("الخبرة", "Experience")],
                  ["education", t("التعليم", "Education")],
                  ["requirements", t("متطلبات الوظيفة", "Job requirements")],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="block text-xs font-black text-[var(--text-secondary)]">
                  {label} (%)
                  <input type="number" min={0} max={100} dir="ltr" disabled={!canManage} value={form.defaultWeights[key]} onChange={(e) => setForm({ ...form, defaultWeights: { ...form.defaultWeights, [key]: Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0))) } })} className={inputCls} />
                </label>
              ))}
            </div>
            <button type="button" disabled={!canManage} onClick={() => setForm({ ...form, defaultWeights: { ...DEFAULT_WEIGHTS } })} className="mt-4 text-xs font-black text-[var(--brand-primary)] underline disabled:opacity-50">
              {t("استعادة الافتراضي", "Reset to default")}
            </button>
          </div>
        </section>

        <section className={cardCls}>
          <div className={cardHead}>{t("نموذج التقديم", "Application form")}</div>
          <div className="p-5">
            <label className="block text-xs font-black text-[var(--text-secondary)]">
              {t("حقل لينكدإن", "LinkedIn field")}
              <select disabled={!canManage} value={form.linkedinField} onChange={(e) => setForm({ ...form, linkedinField: e.target.value as Linkedin })} className={`${inputCls} max-w-xs`}>
                <option value="hidden">{t("مخفي", "Hidden")}</option>
                <option value="optional">{t("اختياري", "Optional")}</option>
                <option value="required">{t("إلزامي", "Required")}</option>
              </select>
            </label>
          </div>
        </section>

        {canManage && (
          <div className="flex justify-end">
            <button type="button" disabled={saving} onClick={() => void save()} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] px-6 text-sm font-black text-white shadow-sm transition hover:opacity-90 disabled:opacity-50">
              {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
              {t("حفظ الإعدادات", "Save settings")}
            </button>
          </div>
        )}
      </div>
    </main>
  );
}