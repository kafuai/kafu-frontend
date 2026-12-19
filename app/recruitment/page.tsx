"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {  Briefcase, GitBranch, Loader2, Settings, UserCheck, UserPlus, Users } from "lucide-react";

import { useLocalization } from "@/components/localization/LocalizationContext";
import { api, Banner } from "@/components/attendance/shared";
import { APP_STATUS_LABELS, barColor, type ApplicationStatus } from "@/components/recruitment/candidateShared";
import { STATUS_LABELS, type JobRecord, type JobStatus, type Lang } from "@/components/recruitment/jobShared";
import { APPLICATION_STATUSES } from "@/src/enterprise/business/recruitment/utils/applicationStatus";

type Dashboard = {
  stats: { active_jobs: number; total_applications: number; new_applications: number; shortlisted: number; last_7_days: number };
  byStatus: Record<string, number>;
  matchDistribution: Record<string, number>;
  recentJobs: JobRecord[];
  quota: { limit: number; used: number; remaining: number };
};

const cardCls = "rounded-[24px] border border-[var(--border-default)] bg-[var(--surface)] p-5 shadow-[var(--shadow-small)]";

const JOB_STATUS_STYLE: Record<JobStatus, string> = {
  draft: "bg-[var(--surface-muted)] text-[var(--text-secondary)]",
  active: "bg-[var(--success-background)] text-[var(--success)]",
  paused: "bg-[var(--warning-background)] text-[var(--warning)]",
  closed: "bg-[var(--critical-background)] text-[var(--critical)]",
};

function Bar({ label, value, total, color }: { label: string; value: number; total: number; color: string }) {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0;
  return (
    <div>
      <div className="flex items-center justify-between text-xs font-black">
        <span>{label}</span>
        <span dir="ltr">{value}</span>
      </div>
      <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-[var(--surface-muted)]">
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
      </div>
    </div>
  );
}

export default function RecruitmentDashboardPage() {
  const { locale } = useLocalization();
  const ar = locale === "ar";
  const lang: Lang = ar ? "ar" : "en";
  const t = (a: string, e: string) => (ar ? a : e);

  const [data, setData] = useState<Dashboard | null>(null);
  const [state, setState] = useState<"loading" | "loaded" | "error">("loading");
  const [error, setError] = useState("");

  useEffect(() => {
    api("/api/recruitment/dashboard")
      .then((r) => {
        setData(r.data as Dashboard);
        setState("loaded");
      })
      .catch((e) => {
        setError(e instanceof Error ? e.message : t("تعذر تحميل اللوحة.", "Unable to load the dashboard."));
        setState("error");
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const total = data?.stats.total_applications ?? 0;
  const dist = data?.matchDistribution ?? {};
  const quotaPct = data && data.quota.limit > 0 ? Math.min(100, Math.round((data.quota.used / data.quota.limit) * 100)) : 0;

  const stats = data
    ? [
        { label: t("وظائف نشطة", "Active jobs"), value: data.stats.active_jobs, note: t("منشورة وتستقبل طلبات", "Published and accepting applications"), icon: Briefcase },
        { label: t("إجمالي الطلبات", "Total applications"), value: data.stats.total_applications, note: `${data.stats.last_7_days} ${t("في آخر 7 أيام", "in the last 7 days")}`, icon: Users },
        { label: t("طلبات جديدة", "New applications"), value: data.stats.new_applications, note: t("لم تُراجع بعد", "Not reviewed yet"), icon: UserPlus },
        { label: t("مرشحون", "Shortlisted"), value: data.stats.shortlisted, note: t("في مرحلة الترشيح", "In the shortlisted stage"), icon: UserCheck },
      ]
    : [];

  const links = [
    { href: "/recruitment/jobs", label: t("الوظائف", "Job Openings"), icon: Briefcase },
    { href: "/recruitment/candidates", label: t("المرشحون", "Candidates"), icon: Users },
    { href: "/recruitment/pipeline", label: t("مسار التوظيف", "Pipeline"), icon: GitBranch },
    { href: "/recruitment/settings", label: t("الإعدادات", "Settings"), icon: Settings },
  ];

  return (
    <main
      dir={ar ? "rtl" : "ltr"}
      className="min-h-[calc(100vh-76px)] bg-[var(--background)] px-4 py-5 text-start text-[var(--text-primary)] sm:px-6 lg:px-8"
    >
      <div className="mx-auto max-w-[1540px] space-y-5">
        <section className="relative overflow-hidden rounded-[28px] border border-[var(--border-default)] bg-[var(--surface)] shadow-[var(--shadow-small)]">
          <div className="absolute inset-y-0 start-0 w-1 bg-[var(--brand-primary)]" />
          <div className="px-6 py-7 md:px-8">
            <span className="inline-flex items-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--brand-subtle)] px-3 py-1.5 text-[11px] font-black text-[var(--brand-primary)]">
              RECRUITMENT
            </span>
            <h1 className="mt-4 text-3xl font-black tracking-tight md:text-4xl">{t("لوحة التوظيف", "Recruitment Dashboard")}</h1>
            <p className="mt-3 max-w-3xl text-sm leading-7 text-[var(--text-secondary)] md:text-base md:leading-8">
              {t("نظرة سريعة على الوظائف والطلبات ونتائج المطابقة.", "A quick overview of jobs, applications and match results.")}
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              {links.map(({ href, label, icon: Icon }) => (
                <Link key={href} href={href} className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface)] px-4 py-2.5 text-xs font-black text-[var(--text-secondary)] transition hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)]">
                  <Icon size={14} />
                  {label}
                </Link>
              ))}
            </div>
          </div>
        </section>

        {state === "loading" && <div className="py-16 text-center text-[var(--brand-primary)]"><Loader2 className="mx-auto animate-spin" /></div>}
        {state === "error" && <Banner kind="error">{error}</Banner>}

        {data && (
          <>
            <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {stats.map(({ label, value, note, icon: Icon }) => (
                <article key={label} className={cardCls}>
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-xs font-black text-[var(--text-muted)]">{label}</p>
                      <h2 className="mt-3 text-3xl font-black tracking-tight">{value}</h2>
                    </div>
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-default)] bg-[var(--surface-muted)] text-[var(--brand-primary)]">
                      <Icon size={16} />
                    </span>
                  </div>
                  <p className="mt-4 border-t border-[var(--border-default)] pt-3 text-[11px] font-bold text-[var(--text-secondary)]">{note}</p>
                </article>
              ))}
            </section>

            <section className="grid gap-4 xl:grid-cols-3">
              <article className={cardCls}>
                <h2 className="text-base font-black">{t("توزيع الطلبات", "Application distribution")}</h2>
                <p className="mt-1 text-xs font-bold text-[var(--text-muted)]">{t("حسب المرحلة", "By stage")}</p>
                <div className="mt-4 space-y-3">
                  {APPLICATION_STATUSES.map((s: ApplicationStatus) => (
                    <Bar key={s} label={APP_STATUS_LABELS[lang][s]} value={data.byStatus[s] ?? 0} total={total} color="var(--brand-primary)" />
                  ))}
                </div>
              </article>

              <article className={cardCls}>
                <h2 className="text-base font-black">{t("توزيع نسب المطابقة", "Match distribution")}</h2>
                <p className="mt-1 text-xs font-bold text-[var(--text-muted)]">{t("المرشحون الذين تم تحليلهم", "Analyzed candidates")}</p>
                <div className="mt-4 space-y-3">
                  <Bar label="80%+" value={dist.high ?? 0} total={total} color={barColor(90)} />
                  <Bar label="60% - 79%" value={dist.good ?? 0} total={total} color={barColor(70)} />
                  <Bar label="40% - 59%" value={dist.fair ?? 0} total={total} color={barColor(50)} />
                  <Bar label={t("أقل من 40%", "Below 40%")} value={dist.low ?? 0} total={total} color={barColor(10)} />
                  <Bar label={t("لم يُحلَّل", "Not analyzed")} value={dist.not_analyzed ?? 0} total={total} color="var(--text-muted)" />
                </div>
              </article>

              <article className={cardCls}>
                <h2 className="text-base font-black">{t("حصة التحليل الشهرية", "Monthly AI analysis quota")}</h2>
                <p className="mt-1 text-xs font-bold text-[var(--text-muted)]">{t("تُحدَّد من إدارة المنصة", "Set by the platform admin")}</p>
                <p className="mt-4 text-3xl font-black" dir="ltr">{data.quota.used} / {data.quota.limit}</p>
                <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-[var(--surface-muted)]">
                  <div className="h-full rounded-full" style={{ width: `${quotaPct}%`, background: quotaPct >= 100 ? "var(--critical)" : quotaPct >= 80 ? "var(--warning)" : "var(--brand-primary)" }} />
                </div>
                <p className="mt-3 text-xs font-bold text-[var(--text-secondary)]">
                  {t(`المتبقي هذا الشهر: ${data.quota.remaining}. يبدأ العداد من الصفر أول كل شهر.`, `Remaining this month: ${data.quota.remaining}. The counter restarts on the 1st of each month.`)}
                </p>
              </article>
            </section>

            <section className="overflow-hidden rounded-[24px] border border-[var(--border-default)] bg-[var(--surface)] shadow-[var(--shadow-small)]">
              <div className="flex items-center justify-between border-b border-[var(--border-default)] bg-[var(--surface-muted)] px-5 py-4">
                <h2 className="text-sm font-black">{t("أحدث الوظائف", "Recent job openings")}</h2>
                <Link href="/recruitment/jobs" className="text-xs font-black text-[var(--brand-primary)]">{t("عرض الكل", "View all")}</Link>
              </div>
              {data.recentJobs.length === 0 ? (
                <p className="px-5 py-10 text-center text-sm font-bold text-[var(--text-secondary)]">{t("لا توجد وظائف بعد.", "No jobs yet.")}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-sm">
                    <tbody className="divide-y divide-[var(--border-default)]">
                      {data.recentJobs.map((job) => (
                        <tr key={job.id} className="transition hover:bg-[var(--surface-muted)]">
                          <td className="px-5 py-3.5 font-black">
                            <Link href={`/recruitment/jobs/${job.id}/edit`} className="hover:text-[var(--brand-primary)]">{job.title}</Link>
                          </td>
                          <td className="px-5 py-3.5">
                            <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-black ${JOB_STATUS_STYLE[job.status]}`}>{STATUS_LABELS[lang][job.status]}</span>
                          </td>
                          <td className="px-5 py-3.5 text-xs font-bold text-[var(--text-secondary)]">{job.applicants ?? 0} {t("متقدم", "applicants")}</td>
                          <td className="px-5 py-3.5 text-xs font-bold text-[var(--text-secondary)]">{job.shortlisted ?? 0} {t("مرشح", "shortlisted")}</td>
                          <td className="px-5 py-3.5">
                            <Link href={`/recruitment/candidates?jobId=${job.id}`} className="text-xs font-black text-[var(--brand-primary)]">{t("المتقدمون", "Applicants")}</Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}