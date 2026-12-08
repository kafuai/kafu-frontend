"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Download, GitCompare, Loader2, Search, Sparkles, Users } from "lucide-react";

import { useLocalization } from "@/components/localization/LocalizationContext";
import { api, Banner } from "@/components/attendance/shared";
import {
  APP_STATUS_LABELS,
  AppStatusBadge,
  BAND_OPTIONS,
  ScoreBadge,
  formatDate,
  type Capabilities,
  type ListItem,
} from "@/components/recruitment/candidateShared";
import type { Lang } from "@/components/recruitment/jobShared";
import { ALLOWED_TRANSITIONS, APPLICATION_STATUSES } from "@/src/enterprise/business/recruitment/utils/applicationStatus";

const PAGE_SIZE = 25;

const ghostBtn =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface)] px-4 text-sm font-black text-[var(--text-secondary)] transition hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)] disabled:cursor-not-allowed disabled:opacity-50";
const primaryBtn =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] px-5 text-sm font-black text-white shadow-sm transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50";
const fieldCls =
  "h-11 rounded-xl border border-[var(--border-default)] bg-[var(--background)] px-3 text-sm font-bold text-[var(--text-primary)] outline-none transition focus:border-[var(--brand-primary)]";
const thCls = "whitespace-nowrap px-4 py-3 text-start text-xs font-black";

function CandidatesView() {
  const { locale } = useLocalization();
  const ar = locale === "ar";
  const lang: Lang = ar ? "ar" : "en";
  const t = (a: string, e: string) => (ar ? a : e);
  const router = useRouter();
  const params = useSearchParams();

  const [jobs, setJobs] = useState<{ id: string; title: string }[]>([]);
  const [items, setItems] = useState<ListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [can, setCan] = useState<Capabilities>({ review: false, cvDownload: false, manage: false });
  const [state, setState] = useState<"loading" | "loaded" | "error">("loading");
  const [error, setError] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [jobId, setJobId] = useState(params.get("jobId") ?? "");
  const [status, setStatus] = useState("");
  const [band, setBand] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sort, setSort] = useState("date");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState("");

  useEffect(() => {
    const handle = setTimeout(() => {
      setDebounced(search.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(handle);
  }, [search]);

  useEffect(() => {
    api("/api/recruitment/jobs")
      .then((r) => setJobs(((r.data ?? []) as { id: string; title: string }[]).map((j) => ({ id: j.id, title: j.title }))))
      .catch(() => undefined);
  }, []);

  const load = useCallback(async () => {
    const q = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(page * PAGE_SIZE), sort });
    if (debounced) q.set("search", debounced);
    if (jobId) q.set("jobId", jobId);
    if (status) q.set("status", status);
    if (band) q.set("band", band);
    if (from) q.set("from", from);
    if (to) q.set("to", to);
    try {
      const r = await api(`/api/recruitment/applications?${q.toString()}`);
      setItems((r.data ?? []) as ListItem[]);
      setTotal(r.total ?? 0);
      setCan(r.can as Capabilities);
      setState("loaded");
    } catch (e) {
      setError(e instanceof Error ? e.message : t("تعذر تحميل المرشحين.", "Unable to load candidates."));
      setState("error");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced, jobId, status, band, from, to, sort, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const filter = (apply: () => void) => {
    apply();
    setPage(0);
  };

  const toggle = (id: string) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  async function changeStatus(item: ListItem, next: string) {
    setBusy(item.id);
    setMsg(null);
    try {
      await api(`/api/recruitment/applications/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      setMsg({ kind: "ok", text: t("تم تغيير الحالة.", "Status updated.") });
      await load();
    } catch (e) {
      setMsg({ kind: "error", text: e instanceof Error ? e.message : t("تعذر التغيير.", "Unable to update.") });
    } finally {
      setBusy("");
    }
  }

  async function downloadCv(item: ListItem) {
    setBusy(item.id);
    try {
      const r = await api(`/api/recruitment/applications/${item.id}/cv`);
      window.location.assign(r.data.url as string);
    } catch (e) {
      setMsg({ kind: "error", text: e instanceof Error ? e.message : t("تعذر تحميل الملف.", "Unable to download the CV.") });
    } finally {
      setBusy("");
    }
  }

  async function analyzeSelected() {
    setBusy("analyze");
    setMsg(null);
    try {
      const r = await api("/api/recruitment/applications/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicationIds: selected.slice(0, 10) }),
      });
      const outcomes = Object.values(r.data as Record<string, { outcome: string }>).map((o) => o.outcome);
      const done = outcomes.filter((o) => o === "done" || o === "cached").length;
      const quota = outcomes.filter((o) => o === "skipped_quota").length;
      setMsg({
        kind: quota > 0 ? "error" : "ok",
        text: t(
          `تم تحليل ${done} من ${outcomes.length}${quota ? ` — انتهت حصة الشهر لـ ${quota}.` : "."}`,
          `Analyzed ${done} of ${outcomes.length}${quota ? ` — monthly quota reached for ${quota}.` : "."}`,
        ),
      });
      setSelected([]);
      await load();
    } catch (e) {
      setMsg({ kind: "error", text: e instanceof Error ? e.message : t("تعذر التحليل.", "Analysis failed.") });
    } finally {
      setBusy("");
    }
  }

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <main
      dir={ar ? "rtl" : "ltr"}
      className="min-h-[calc(100vh-76px)] bg-[var(--background)] px-4 py-5 text-start text-[var(--text-primary)] sm:px-6 lg:px-8"
    >
      <div className="mx-auto max-w-[1540px]">
        <section className="relative overflow-hidden rounded-[28px] border border-[var(--border-default)] bg-[var(--surface)] shadow-[var(--shadow-small)]">
          <div className="absolute inset-y-0 start-0 w-1 bg-[var(--brand-primary)]" />
          <div className="px-6 py-7 md:px-8">
            <span className="inline-flex items-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--brand-subtle)] px-3 py-1.5 text-[11px] font-black text-[var(--brand-primary)]">
              <span className="h-2 w-2 rounded-full bg-[var(--brand-primary)]" />
              RECRUITMENT
            </span>
            <h1 className="mt-4 text-3xl font-black tracking-tight md:text-4xl">{t("المرشحون", "Candidates")}</h1>
            <p className="mt-3 max-w-3xl text-sm leading-7 text-[var(--text-secondary)] md:text-base md:leading-8">
              {t(
                "راجع المتقدمين، شاهد نسبة مطابقتهم لكل وظيفة، وقارن بينهم. التوصيات استشارية والقرار النهائي لك.",
                "Review applicants, see how well each matches a job, and compare them. AI recommendations are advisory; the final decision is yours.",
              )}
            </p>
          </div>
        </section>

        {msg && (
          <div className="mt-4">
            <Banner kind={msg.kind}>{msg.text}</Banner>
          </div>
        )}

        <section className="mt-5 overflow-hidden rounded-[24px] border border-[var(--border-default)] bg-[var(--surface)] shadow-[var(--shadow-small)]">
          <div className="space-y-3 border-b border-[var(--border-default)] bg-[var(--surface-muted)] p-5">
            <div className="relative">
              <Search className={`absolute top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)] ${ar ? "right-3" : "left-3"}`} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("ابحث بالاسم أو البريد...", "Search by name or email...")}
                className={`${fieldCls} w-full ${ar ? "pr-10" : "pl-10"}`}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <select value={jobId} onChange={(e) => filter(() => setJobId(e.target.value))} className={fieldCls}>
                <option value="">{t("كل الوظائف", "All jobs")}</option>
                {jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.title}
                  </option>
                ))}
              </select>
              <select value={status} onChange={(e) => filter(() => setStatus(e.target.value))} className={fieldCls}>
                <option value="">{t("كل الحالات", "All statuses")}</option>
                {APPLICATION_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {APP_STATUS_LABELS[lang][s]}
                  </option>
                ))}
              </select>
              <select value={band} onChange={(e) => filter(() => setBand(e.target.value))} className={fieldCls}>
                {BAND_OPTIONS[lang].map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <input type="date" dir="ltr" value={from} onChange={(e) => filter(() => setFrom(e.target.value))} className={fieldCls} aria-label={t("من تاريخ", "From date")} />
              <input type="date" dir="ltr" value={to} onChange={(e) => filter(() => setTo(e.target.value))} className={fieldCls} aria-label={t("إلى تاريخ", "To date")} />
              <select value={sort} onChange={(e) => filter(() => setSort(e.target.value))} className={fieldCls}>
                <option value="date">{t("الأحدث أولًا", "Newest first")}</option>
                <option value="score">{t("الأعلى مطابقة أولًا", "Best match first")}</option>
              </select>
            </div>

            {selected.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--brand-primary)] bg-[var(--brand-subtle)] px-4 py-3">
                <span className="text-xs font-black text-[var(--brand-primary)]">
                  {selected.length} {t("محدد", "selected")}
                </span>
                <button
                  type="button"
                  className={ghostBtn}
                  disabled={selected.length < 2 || selected.length > 3}
                  onClick={() => router.push(`/recruitment/compare?ids=${selected.join(",")}`)}
                >
                  <GitCompare size={16} />
                  {t("مقارنة (2-3)", "Compare (2-3)")}
                </button>
                {can.manage && (
                  <button type="button" className={primaryBtn} disabled={busy === "analyze" || selected.length > 10} onClick={() => void analyzeSelected()}>
                    {busy === "analyze" ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                    {t("تحليل المحدد", "Analyze selected")}
                  </button>
                )}
                <button type="button" className="text-xs font-black text-[var(--text-secondary)] underline" onClick={() => setSelected([])}>
                  {t("إلغاء التحديد", "Clear")}
                </button>
              </div>
            )}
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
                  <th className="w-10 px-4 py-3" />
                  <th className={thCls}>{t("الاسم", "Full name")}</th>
                  <th className={thCls}>{t("البريد", "Email")}</th>
                  <th className={thCls}>{t("الجوال", "Phone")}</th>
                  <th className={thCls}>{t("الوظيفة", "Job applied")}</th>
                  <th className={thCls}>{t("تاريخ التقديم", "Applied")}</th>
                  <th className={thCls}>{t("نسبة المطابقة", "AI match")}</th>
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
                ) : items.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-14 text-center">
                      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--surface-muted)] text-[var(--text-muted)]">
                        <Users size={20} />
                      </span>
                      <p className="mt-3 text-sm font-bold text-[var(--text-secondary)]">{t("لا يوجد مرشحون مطابقون.", "No matching candidates.")}</p>
                    </td>
                  </tr>
                ) : (
                  items.map((item) => (
                    <tr key={item.id} className="transition hover:bg-[var(--surface-muted)]">
                      <td className="px-4 py-3.5">
                        <input
                          type="checkbox"
                          aria-label={t("تحديد", "Select")}
                          className="h-4 w-4 accent-[var(--brand-primary)]"
                          checked={selected.includes(item.id)}
                          onChange={() => toggle(item.id)}
                        />
                      </td>
                      <td className="px-4 py-3.5 font-black">
                        <Link href={`/recruitment/candidates/${item.id}`} className="hover:text-[var(--brand-primary)]">
                          {item.full_name}
                        </Link>
                      </td>
                      <td className="px-4 py-3.5 font-bold text-[var(--text-secondary)]" dir="ltr">{item.email}</td>
                      <td className="px-4 py-3.5 font-bold text-[var(--text-secondary)]" dir="ltr">{item.phone ?? "—"}</td>
                      <td className="px-4 py-3.5 font-bold text-[var(--text-secondary)]">{item.jobTitle}</td>
                      <td className="whitespace-nowrap px-4 py-3.5 font-bold text-[var(--text-muted)]">{formatDate(item.submitted_at, lang)}</td>
                      <td className="px-4 py-3.5">
                        <ScoreBadge score={item.match_score} aiStatus={item.ai_status} lang={lang} />
                      </td>
                      <td className="px-4 py-3.5">
                        {can.review ? (
                          <select
                            value={item.status}
                            disabled={busy === item.id}
                            onChange={(e) => void changeStatus(item, e.target.value)}
                            className="h-9 rounded-lg border border-[var(--border-default)] bg-[var(--background)] px-2 text-xs font-black outline-none focus:border-[var(--brand-primary)]"
                          >
                            <option value={item.status}>{APP_STATUS_LABELS[lang][item.status]}</option>
                            {ALLOWED_TRANSITIONS[item.status].map((s) => (
                              <option key={s} value={s}>
                                → {APP_STATUS_LABELS[lang][s]}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <AppStatusBadge status={item.status} lang={lang} />
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex gap-1.5">
                          <Link
                            href={`/recruitment/candidates/${item.id}`}
                            className="inline-flex h-9 items-center rounded-lg border border-[var(--border-default)] bg-[var(--surface)] px-3 text-xs font-black text-[var(--text-secondary)] hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)]"
                          >
                            {t("عرض", "View")}
                          </Link>
                          {can.cvDownload && (
                            <button
                              type="button"
                              title={t("تحميل السيرة الذاتية", "Download CV")}
                              aria-label={t("تحميل السيرة الذاتية", "Download CV")}
                              disabled={busy === item.id}
                              onClick={() => void downloadCv(item)}
                              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--surface)] text-[var(--text-secondary)] hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)] disabled:opacity-40"
                            >
                              <Download size={15} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-default)] bg-[var(--surface-muted)] px-5 py-3">
            <span className="text-xs font-bold text-[var(--text-secondary)]">
              {total} {t("مرشح", "candidates")} · {t("صفحة", "page")} {page + 1} / {pages}
            </span>
            <div className="flex gap-2">
              <button type="button" className={ghostBtn} disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
                {t("السابق", "Previous")}
              </button>
              <button type="button" className={ghostBtn} disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>
                {t("التالي", "Next")}
              </button>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

export default function CandidatesPage() {
  return (
    <Suspense fallback={null}>
      <CandidatesView />
    </Suspense>
  );
}