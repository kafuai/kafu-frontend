"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Briefcase,
  Eye,
  Link2,
  Loader2,
  Pause,
  Pencil,
  Play,
  Plus,
  Rocket,
  Search,
  Trash2,
  Users,
  X,
  XCircle,
} from "lucide-react";

import { useLocalization } from "@/components/localization/LocalizationContext";
import { api, Banner } from "@/components/attendance/shared";
import JobPostingView from "@/components/recruitment/JobPostingView";
import {
  EMPLOYMENT_LABELS,
  STATUS_LABELS,
  type JobRecord,
  type JobStatus,
  type Lang,
  type PublicJobView,
} from "@/components/recruitment/jobShared";

const ghostBtn =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface)] px-4 text-sm font-black text-[var(--text-secondary)] transition hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)] disabled:cursor-not-allowed disabled:opacity-50";
const primaryBtn =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] px-5 text-sm font-black text-white shadow-sm transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50";
const iconBtn =
  "inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--surface)] text-[var(--text-secondary)] transition hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)] disabled:cursor-not-allowed disabled:opacity-40";
const thCls = "whitespace-nowrap px-5 py-3 text-start text-xs font-black";

const STATUS_STYLE: Record<JobStatus, string> = {
  draft: "bg-[var(--surface-muted)] text-[var(--text-secondary)]",
  active: "bg-[var(--success-background)] text-[var(--success)]",
  paused: "bg-[var(--warning-background)] text-[var(--warning)]",
  closed: "bg-[var(--critical-background)] text-[var(--critical)]",
};

function toPreview(job: JobRecord): PublicJobView {
  return {
    title: job.title,
    organizationName: "",
    language: job.language,
    description: job.description,
    responsibilities: job.responsibilities,
    requirements: job.requirements,
    qualifications: job.qualifications,
    skills: job.skills ?? [],
    location: job.location,
    employmentType: job.employment_type,
    workplaceType: job.workplace_type,
    expiresAt: job.expires_at,
    linkedinField: "optional",
    screeningQuestions: job.screening_questions ?? [],
  };
}

export default function JobOpeningsPage() {
  const { locale } = useLocalization();
  const ar = locale === "ar";
  const lang: Lang = ar ? "ar" : "en";
  const t = (a: string, e: string) => (ar ? a : e);

  const [jobs, setJobs] = useState<JobRecord[]>([]);
  const [orgSlug, setOrgSlug] = useState<string | null>(null);
  const [departments, setDepartments] = useState<Record<string, string>>({});
  const [state, setState] = useState<"loading" | "loaded" | "error">("loading");
  const [error, setError] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | JobStatus>("all");
  const [busyId, setBusyId] = useState("");
  const [preview, setPreview] = useState<JobRecord | null>(null);

  const load = useCallback(async () => {
    try {
      const [jobsResult, deptResult] = await Promise.all([
        api("/api/recruitment/jobs"),
        api("/api/departments").catch(() => ({ data: [] })),
      ]);
      setJobs((jobsResult.data ?? []) as JobRecord[]);
      setOrgSlug(jobsResult.organizationSlug ?? null);
      setDepartments(
        Object.fromEntries(((deptResult.data ?? []) as { id: string; name: string }[]).map((d) => [d.id, d.name])),
      );
      setState("loaded");
    } catch (e) {
      setError(e instanceof Error ? e.message : t("تعذر تحميل الوظائف.", "Unable to load jobs."));
      setState("error");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLocaleLowerCase();
    return jobs.filter(
      (job) => (filter === "all" || job.status === filter) && job.title.toLocaleLowerCase().includes(q),
    );
  }, [jobs, search, filter]);

  const count = (status: JobStatus) => jobs.filter((j) => j.status === status).length;

  const date = (value: string) =>
    new Intl.DateTimeFormat(ar ? "ar-SA-u-ca-gregory-nu-latn" : "en-US", { dateStyle: "medium" }).format(new Date(value));

  async function run(job: JobRecord, request: () => Promise<unknown>, success: string) {
    setBusyId(job.id);
    setMsg(null);
    try {
      await request();
      setMsg({ kind: "ok", text: success });
      await load();
    } catch (e) {
      setMsg({ kind: "error", text: e instanceof Error ? e.message : t("تعذر تنفيذ العملية.", "The operation failed.") });
    } finally {
      setBusyId("");
    }
  }

  const changeStatus = (job: JobRecord, action: "publish" | "activate" | "pause" | "close", success: string) => {
    if (action === "close" && !window.confirm(t("إغلاق الوظيفة سيوقف استقبال الطلبات. المتابعة؟", "Closing the job stops new applications. Continue?"))) return;
    void run(
      job,
      () =>
        api(`/api/recruitment/jobs/${job.id}/status`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        }),
      success,
    );
  };

  const remove = (job: JobRecord) => {
    if (!window.confirm(t("حذف هذه المسودة نهائيًا؟", "Delete this draft permanently?"))) return;
    void run(job, () => api(`/api/recruitment/jobs/${job.id}`, { method: "DELETE" }), t("تم حذف المسودة.", "Draft deleted."));
  };

  async function copyLink(job: JobRecord) {
    if (!orgSlug) return;
    const url = `${window.location.origin}/careers/${orgSlug}/${job.slug}`;
    try {
      await navigator.clipboard.writeText(url);
      setMsg({ kind: "ok", text: t("تم نسخ رابط التقديم.", "Application link copied.") });
    } catch {
      setMsg({ kind: "error", text: url });
    }
  }

  const filters: { key: "all" | JobStatus; label: string }[] = [
    { key: "all", label: t("الكل", "All") },
    { key: "draft", label: STATUS_LABELS[lang].draft },
    { key: "active", label: STATUS_LABELS[lang].active },
    { key: "paused", label: STATUS_LABELS[lang].paused },
    { key: "closed", label: STATUS_LABELS[lang].closed },
  ];

  return (
    <main
      dir={ar ? "rtl" : "ltr"}
      className="min-h-[calc(100vh-76px)] bg-[var(--background)] px-4 py-5 text-start text-[var(--text-primary)] sm:px-6 lg:px-8"
    >
      <div className="mx-auto max-w-[1540px]">
        <section className="relative overflow-hidden rounded-[28px] border border-[var(--border-default)] bg-[var(--surface)] shadow-[var(--shadow-small)]">
          <div className="absolute inset-y-0 start-0 w-1 bg-[var(--brand-primary)]" />
          <div className="grid gap-6 px-6 py-7 md:px-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:py-8">
            <div className="min-w-0">
              <span className="inline-flex items-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--brand-subtle)] px-3 py-1.5 text-[11px] font-black text-[var(--brand-primary)]">
                <span className="h-2 w-2 rounded-full bg-[var(--brand-primary)]" />
                RECRUITMENT
              </span>
              <h1 className="mt-4 text-3xl font-black tracking-tight md:text-4xl">{t("الوظائف الشاغرة", "Job Openings")}</h1>
              <p className="mt-3 max-w-3xl text-sm leading-7 text-[var(--text-secondary)] md:text-base md:leading-8">
                {t(
                  "أنشئ الوظائف، انشرها برابط تقديم عام، وتابع المتقدمين لكل وظيفة.",
                  "Create jobs, publish them with a public application link, and follow the applicants for each one.",
                )}
              </p>
              {state === "loaded" && jobs.length > 0 && (
                <div className="mt-5 flex flex-wrap gap-2">
                  <span className="rounded-lg bg-[var(--surface-muted)] px-3 py-2 text-xs font-bold text-[var(--text-secondary)]">
                    {t("الكل", "All")}: {jobs.length}
                  </span>
                  <span className="rounded-lg bg-[var(--success-background)] px-3 py-2 text-xs font-bold text-[var(--success)]">
                    {STATUS_LABELS[lang].active}: {count("active")}
                  </span>
                  <span className="rounded-lg bg-[var(--warning-background)] px-3 py-2 text-xs font-bold text-[var(--warning)]">
                    {STATUS_LABELS[lang].draft}: {count("draft")}
                  </span>
                </div>
              )}
            </div>
            <Link href="/recruitment/jobs/new" className={primaryBtn}>
              <Plus size={16} />
              {t("إنشاء وظيفة", "Create job")}
            </Link>
          </div>
        </section>

        {msg && (
          <div className="mt-4">
            <Banner kind={msg.kind}>{msg.text}</Banner>
          </div>
        )}

        <section className="mt-5 overflow-hidden rounded-[24px] border border-[var(--border-default)] bg-[var(--surface)] shadow-[var(--shadow-small)]">
          <div className="border-b border-[var(--border-default)] bg-[var(--surface-muted)] p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative min-w-0 flex-1">
                <Search
                  className={`absolute top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)] ${ar ? "right-3" : "left-3"}`}
                />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t("ابحث بعنوان الوظيفة...", "Search by job title...")}
                  className={`h-11 w-full rounded-xl border border-[var(--border-default)] bg-[var(--background)] text-sm font-bold outline-none transition placeholder:text-[var(--text-muted)] focus:border-[var(--brand-primary)] ${
                    ar ? "pr-10 pl-3" : "pl-10 pr-3"
                  }`}
                />
              </div>
              <div className="flex gap-2 overflow-x-auto">
                {filters.map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setFilter(f.key)}
                    className={`shrink-0 rounded-lg px-3 py-2.5 text-xs font-extrabold transition ${
                      filter === f.key
                        ? "border-2 border-[var(--text-primary)] bg-[var(--surface)] text-[var(--text-primary)]"
                        : "border-2 border-transparent bg-[var(--surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {state === "error" && (
            <p role="alert" className="m-5 rounded-xl border border-red-200 bg-[var(--critical-background)] px-4 py-3 text-sm font-bold text-[var(--critical)]">
              {error}
            </p>
          )}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] text-sm">
              <thead className="bg-[var(--muted)]/50 text-[var(--text-muted)]">
                <tr>
                  <th className={thCls}>{t("الوظيفة", "Job title")}</th>
                  <th className={thCls}>{t("القسم", "Department")}</th>
                  <th className={thCls}>{t("الموقع", "Location")}</th>
                  <th className={thCls}>{t("نوع التوظيف", "Employment type")}</th>
                  <th className={thCls}>{t("المتقدمون", "Applicants")}</th>
                  <th className={thCls}>{t("المرشحون", "Shortlisted")}</th>
                  <th className={thCls}>{t("تاريخ الإنشاء", "Created")}</th>
                  <th className={thCls}>{t("الحالة", "Status")}</th>
                  <th className={thCls}>{t("الإجراءات", "Actions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)]">
                {state === "loading" ? (
                  <tr>
                    <td colSpan={9} className="py-14 text-center text-[var(--brand-primary)]">
                      <Loader2 className="mx-auto animate-spin" />
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-14 text-center">
                      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--surface-muted)] text-[var(--text-muted)]">
                        <Briefcase size={20} />
                      </span>
                      <p className="mt-3 text-sm font-bold text-[var(--text-secondary)]">
                        {jobs.length === 0
                          ? t("لا توجد وظائف بعد. ابدأ بإنشاء أول وظيفة.", "No jobs yet. Create your first job.")
                          : t("لا توجد نتائج مطابقة.", "No matching jobs.")}
                      </p>
                    </td>
                  </tr>
                ) : (
                  filtered.map((job) => {
                    const busy = busyId === job.id;
                    return (
                      <tr key={job.id} className="transition hover:bg-[var(--surface-muted)]">
                        <td className="px-5 py-4 font-black">{job.title}</td>
                        <td className="px-5 py-4 font-bold text-[var(--text-secondary)]">
                          {(job.department_id && departments[job.department_id]) || "—"}
                        </td>
                        <td className="px-5 py-4 font-bold text-[var(--text-secondary)]">{job.location || "—"}</td>
                        <td className="px-5 py-4 font-bold text-[var(--text-secondary)]">
                          {EMPLOYMENT_LABELS[lang][job.employment_type] ?? job.employment_type}
                        </td>
                        <td className="px-5 py-4 font-black">{job.applicants ?? 0}</td>
                        <td className="px-5 py-4 font-black">{job.shortlisted ?? 0}</td>
                        <td className="whitespace-nowrap px-5 py-4 font-bold text-[var(--text-muted)]">{date(job.created_at)}</td>
                        <td className="px-5 py-4">
                          <div className="flex flex-col items-start gap-1">
                            <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-black ${STATUS_STYLE[job.status]}`}>
                              <span className="h-1.5 w-1.5 rounded-full bg-current" />
                              {STATUS_LABELS[lang][job.status]}
                            </span>
                            {job.status === "active" && job.is_expired && (
                              <span className="text-[10px] font-black text-[var(--warning)]">{t("انتهى موعد التقديم", "Deadline passed")}</span>
                            )}
                          </div>
                        </td>
                        <td className="px-5 py-4">
                          <div className="flex flex-wrap gap-1.5">
                            <button type="button" title={t("عرض", "View")} aria-label={t("عرض", "View")} className={iconBtn} onClick={() => setPreview(job)}>
                              <Eye size={15} />
                            </button>
                            <Link href={`/recruitment/jobs/${job.id}/edit`} title={t("تعديل", "Edit")} aria-label={t("تعديل", "Edit")} className={iconBtn}>
                              <Pencil size={15} />
                            </Link>
                            <Link
                              href={`/recruitment/candidates?jobId=${job.id}`}
                              title={t("عرض المتقدمين", "View applicants")}
                              aria-label={t("عرض المتقدمين", "View applicants")}
                              className={iconBtn}
                            >
                              <Users size={15} />
                            </Link>
                            <button
                              type="button"
                              title={t("نسخ رابط التقديم", "Copy application link")}
                              aria-label={t("نسخ رابط التقديم", "Copy application link")}
                              disabled={job.status !== "active" || !orgSlug}
                              className={iconBtn}
                              onClick={() => void copyLink(job)}
                            >
                              <Link2 size={15} />
                            </button>

                            {job.status === "draft" && (
                              <button type="button" title={t("نشر", "Publish")} aria-label={t("نشر", "Publish")} disabled={busy} className={iconBtn} onClick={() => changeStatus(job, "publish", t("تم نشر الوظيفة.", "Job published."))}>
                                <Rocket size={15} />
                              </button>
                            )}
                            {job.status === "active" && (
                              <button type="button" title={t("إيقاف مؤقت", "Pause")} aria-label={t("إيقاف مؤقت", "Pause")} disabled={busy} className={iconBtn} onClick={() => changeStatus(job, "pause", t("تم إيقاف الوظيفة مؤقتًا.", "Job paused."))}>
                                <Pause size={15} />
                              </button>
                            )}
                            {(job.status === "paused" || job.status === "closed") && (
                              <button type="button" title={t("تفعيل", "Activate")} aria-label={t("تفعيل", "Activate")} disabled={busy} className={iconBtn} onClick={() => changeStatus(job, "activate", t("تم تفعيل الوظيفة.", "Job activated."))}>
                                <Play size={15} />
                              </button>
                            )}
                            {(job.status === "active" || job.status === "paused") && (
                              <button type="button" title={t("إغلاق", "Close")} aria-label={t("إغلاق", "Close")} disabled={busy} className={iconBtn} onClick={() => changeStatus(job, "close", t("تم إغلاق الوظيفة.", "Job closed."))}>
                                <XCircle size={15} />
                              </button>
                            )}
                            {job.status === "draft" && (
                              <button type="button" title={t("حذف", "Delete")} aria-label={t("حذف", "Delete")} disabled={busy} className={iconBtn} onClick={() => remove(job)}>
                                <Trash2 size={15} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {preview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-[2px] sm:p-6"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setPreview(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            dir={preview.language === "ar" ? "rtl" : "ltr"}
            className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-[28px] border border-[var(--border-default)] bg-[var(--surface)] shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3 border-b border-[var(--border-default)] bg-[var(--brand-subtle)] px-6 py-4">
              <p className="text-xs font-black text-[var(--brand-primary)]">{t("معاينة الوظيفة", "JOB PREVIEW")}</p>
              <button
                type="button"
                aria-label={t("إغلاق", "Close")}
                onClick={() => setPreview(null)}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-default)] bg-[var(--surface)] text-[var(--text-secondary)] hover:border-[var(--brand-primary)]"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-6 md:p-8">
              <JobPostingView job={toPreview(preview)} showQuestions />
            </div>
          </section>
        </div>
      )}
    </main>
  );
}