"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Download, ExternalLink, Loader2, Mail, Pencil, Phone, Sparkles, Trash2 } from "lucide-react";

import { useLocalization } from "@/components/localization/LocalizationContext";
import { api, Banner } from "@/components/attendance/shared";
import { ALLOWED_TRANSITIONS } from "@/src/enterprise/business/recruitment/utils/applicationStatus";
import {
  AI_STATUS_LABELS,
  APP_STATUS_LABELS,
  AppStatusBadge,
  CRITERION_LABELS,
  EVENT_LABELS,
  RECOMMENDATION_LABELS,
  ScoreBadge,
  ScoreBar,
  formatDate,
  scoreTone,
  type ApplicationDetail,
  type ApplicationStatus,
  type Capabilities,
  type NoteItem,
  type StoredAssessment,
} from "./candidateShared";
import type { Lang } from "./jobShared";

type Tab = "overview" | "cv" | "ai" | "application";

const cardCls = "overflow-hidden rounded-[24px] border border-[var(--border-default)] bg-[var(--surface)] shadow-[var(--shadow-small)]";
const cardHead = "border-b border-[var(--border-default)] bg-[var(--surface-muted)] px-5 py-4 text-sm font-black";
const ghostBtn =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface)] px-4 text-xs font-black text-[var(--text-secondary)] transition hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)] disabled:cursor-not-allowed disabled:opacity-50";
const primaryBtn =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] px-4 text-xs font-black text-white shadow-sm transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50";

const chip = (tone: "ok" | "warn" | "brand") =>
  `rounded-full px-2.5 py-1 text-xs font-black ${
    tone === "ok"
      ? "bg-[var(--success-background)] text-[var(--success)]"
      : tone === "warn"
        ? "bg-[var(--warning-background)] text-[var(--warning)]"
        : "bg-[var(--brand-subtle)] text-[var(--brand-primary)]"
  }`;

function List({ items, empty }: { items: string[]; empty: string }) {
  if (items.length === 0) return <p className="text-sm font-bold text-[var(--text-muted)]">{empty}</p>;
  return (
    <ul className="list-disc space-y-1.5 ps-5 text-sm leading-7 text-[var(--text-secondary)]">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

function AiTab({ a, lang }: { a: StoredAssessment; lang: Lang }) {
  const t = (ar: string, en: string) => (lang === "ar" ? ar : en);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-muted)] p-4">
        <span className={`rounded-2xl px-5 py-3 text-3xl font-black ${scoreTone(a.overallScore)}`} dir="ltr">
          {a.overallScore.toFixed(1)}%
        </span>
        <div>
          <p className="text-xs font-black text-[var(--text-muted)]">{t("نسبة المطابقة الإجمالية", "Overall match")}</p>
          <p className="mt-1 text-sm font-black">{RECOMMENDATION_LABELS[lang][a.recommendation]}</p>
          <p className="mt-1 text-[11px] font-bold text-[var(--text-muted)]">
            {t("توصية استشارية فقط. القرار النهائي للموارد البشرية.", "Advisory only. The hiring decision is yours.")}
          </p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {(["skills", "experience", "education", "requirements"] as const).map((key) => (
          <ScoreBar key={key} label={CRITERION_LABELS[lang][key]} value={a.scores[key]} weight={a.weights[key]} />
        ))}
      </div>

      {a.summary && (
        <div>
          <h4 className="text-xs font-black text-[var(--text-muted)]">{t("ملخص الذكاء الاصطناعي", "AI summary")}</h4>
          <p className="mt-2 text-sm leading-7 text-[var(--text-secondary)]">{a.summary}</p>
        </div>
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <h4 className="text-xs font-black text-[var(--text-muted)]">{t("مهارات مثبتة في السيرة", "Matched skills")}</h4>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {a.matchedSkills.length ? a.matchedSkills.map((s) => <span key={s} className={chip("ok")}>{s}</span>) : <span className="text-sm font-bold text-[var(--text-muted)]">—</span>}
          </div>
        </div>
        <div>
          <h4 className="text-xs font-black text-[var(--text-muted)]">{t("مهارات غير مثبتة في السيرة", "Not evidenced skills")}</h4>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {a.notEvidencedSkills.length ? a.notEvidencedSkills.map((s) => <span key={s} className={chip("warn")}>{s}</span>) : <span className="text-sm font-bold text-[var(--text-muted)]">—</span>}
          </div>
          <p className="mt-2 text-[11px] font-bold text-[var(--text-muted)]">
            {t("عدم ذكرها في السيرة لا يعني أن المرشح لا يمتلكها.", "Not being mentioned in the CV does not mean the candidate lacks them.")}
          </p>
        </div>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <h4 className="mb-2 text-xs font-black text-[var(--text-muted)]">{t("نقاط القوة", "Strengths")}</h4>
          <List items={a.strengths} empty="—" />
        </div>
        <div>
          <h4 className="mb-2 text-xs font-black text-[var(--text-muted)]">{t("فجوات", "Gaps")}</h4>
          <List items={a.gaps} empty="—" />
        </div>
      </div>

      {(a.experienceAnalysis || a.educationAnalysis) && (
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <h4 className="text-xs font-black text-[var(--text-muted)]">{t("تحليل الخبرة", "Experience analysis")}</h4>
            <p className="mt-2 text-sm leading-7 text-[var(--text-secondary)]">{a.experienceAnalysis || "—"}</p>
          </div>
          <div>
            <h4 className="text-xs font-black text-[var(--text-muted)]">{t("تحليل التعليم", "Education analysis")}</h4>
            <p className="mt-2 text-sm leading-7 text-[var(--text-secondary)]">{a.educationAnalysis || "—"}</p>
          </div>
        </div>
      )}

      {a.evidence.length > 0 && (
        <div>
          <h4 className="mb-2 text-xs font-black text-[var(--text-muted)]">{t("الأدلة من السيرة الذاتية", "Evidence from the CV")}</h4>
          <div className="space-y-2">
            {a.evidence.map((e, i) => (
              <blockquote key={i} className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-muted)] p-3 text-sm">
                <span className="text-[11px] font-black text-[var(--brand-primary)]">{CRITERION_LABELS[lang][e.criterion]}</span>
                {e.quote && <p className="mt-1 font-bold">“{e.quote}”</p>}
                {e.note && <p className="mt-1 text-xs text-[var(--text-secondary)]">{e.note}</p>}
              </blockquote>
            ))}
          </div>
        </div>
      )}

      <p className="text-[11px] font-bold text-[var(--text-muted)]" dir="ltr">
        {a.model} · {a.promptVersion} · {formatDate(a.generatedAt, "en", true)}
      </p>
    </div>
  );
}

export default function CandidateProfile({ id }: { id: string }) {
  const { locale } = useLocalization();
  const ar = locale === "ar";
  const lang: Lang = ar ? "ar" : "en";
  const t = (a: string, e: string) => (ar ? a : e);
  const BackIcon = ar ? ArrowRight : ArrowLeft;

  const [detail, setDetail] = useState<ApplicationDetail | null>(null);
  const [can, setCan] = useState<Capabilities>({ review: false, cvDownload: false, manage: false });
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [tab, setTab] = useState<Tab>("overview");
  const [state, setState] = useState<"loading" | "loaded" | "error">("loading");
  const [error, setError] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState("");
  const [noteText, setNoteText] = useState("");
  const [editId, setEditId] = useState("");
  const [editText, setEditText] = useState("");

  const load = useCallback(async () => {
    try {
      const [d, n] = await Promise.all([
        api(`/api/recruitment/applications/${id}`),
        api(`/api/recruitment/applications/${id}/notes`),
      ]);
      setDetail(d.data as ApplicationDetail);
      setCan(d.can as Capabilities);
      setNotes((n.data ?? []) as NoteItem[]);
      setState("loaded");
    } catch (e) {
      setError(e instanceof Error ? e.message : t("تعذر تحميل المرشح.", "Unable to load the candidate."));
      setState("error");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(key: string, request: () => Promise<unknown>, success?: string) {
    setBusy(key);
    setMsg(null);
    try {
      await request();
      if (success) setMsg({ kind: "ok", text: success });
      await load();
    } catch (e) {
      setMsg({ kind: "error", text: e instanceof Error ? e.message : t("تعذر تنفيذ العملية.", "The operation failed.") });
    } finally {
      setBusy("");
    }
  }

  const json = (method: string, body: unknown) => ({
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const moveTo = (status: ApplicationStatus) =>
    run("status", () => api(`/api/recruitment/applications/${id}`, json("PATCH", { status })), t("تم تغيير الحالة.", "Status updated."));

  const analyze = (force: boolean) =>
    run(
      "analyze",
      async () => {
        const r = await api(`/api/recruitment/applications/${id}/analyze`, json("POST", { force }));
        const outcome = (r.data as { outcome: string }).outcome;
        if (outcome === "skipped_quota") throw new Error(t("انتهت حصة التحليل الشهرية لمؤسستك.", "Your organization's monthly analysis quota is used up."));
        if (outcome === "failed") throw new Error(t("فشل التحليل. حاول لاحقًا.", "The analysis failed. Try again later."));
      },
      t("اكتمل التحليل.", "Analysis complete."),
    );

  async function downloadCv() {
    setBusy("cv");
    try {
      const r = await api(`/api/recruitment/applications/${id}/cv`);
      window.location.assign(r.data.url as string);
    } catch (e) {
      setMsg({ kind: "error", text: e instanceof Error ? e.message : t("تعذر تحميل الملف.", "Unable to download the CV.") });
    } finally {
      setBusy("");
    }
  }

  if (state === "loading") {
    return (
      <main className="flex min-h-[calc(100vh-76px)] items-center justify-center bg-[var(--background)] text-[var(--brand-primary)]">
        <Loader2 className="h-8 w-8 animate-spin" />
      </main>
    );
  }

  if (state === "error" || !detail) {
    return (
      <main dir={ar ? "rtl" : "ltr"} className="min-h-[calc(100vh-76px)] bg-[var(--background)] px-4 py-8">
        <div className="mx-auto max-w-xl space-y-4">
          <Banner kind="error">{error}</Banner>
          <Link href="/recruitment/candidates" className={ghostBtn}>
            <BackIcon size={14} />
            {t("العودة للمرشحين", "Back to candidates")}
          </Link>
        </div>
      </main>
    );
  }

  const a = detail.assessment;
  const profile = a?.profile;
  const tabs: { key: Tab; label: string }[] = [
    { key: "overview", label: t("نظرة عامة", "Overview") },
    { key: "cv", label: t("السيرة الذاتية", "CV") },
    { key: "ai", label: t("تحليل الذكاء الاصطناعي", "AI Analysis") },
    { key: "application", label: t("الطلب", "Application") },
  ];
  const targets = ALLOWED_TRANSITIONS[detail.status];
  const targetLabel: Record<ApplicationStatus, string> = {
    new: t("إعادة لجديد", "Reset to new"),
    reviewed: t("تمت المراجعة", "Mark reviewed"),
    shortlisted: t("ترشيح", "Shortlist"),
    accepted: t("قبول", "Accept"),
    rejected: t("رفض", "Reject"),
  };

  return (
    <main
      dir={ar ? "rtl" : "ltr"}
      className="min-h-[calc(100vh-76px)] bg-[var(--background)] px-4 py-5 text-start text-[var(--text-primary)] sm:px-6 lg:px-8"
    >
      <div className="mx-auto max-w-[1400px] space-y-5">
        {/* Header */}
        <section className="relative overflow-hidden rounded-[28px] border border-[var(--border-default)] bg-[var(--surface)] shadow-[var(--shadow-small)]">
          <div className="absolute inset-y-0 start-0 w-1 bg-[var(--brand-primary)]" />
          <div className="space-y-4 px-6 py-6 md:px-8">
            <Link href="/recruitment/candidates" className="inline-flex items-center gap-1.5 text-xs font-black text-[var(--text-secondary)] hover:text-[var(--brand-primary)]">
              <BackIcon size={14} />
              {t("المرشحون", "Candidates")}
            </Link>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <h1 className="text-2xl font-black tracking-tight md:text-3xl">{detail.full_name}</h1>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-bold text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1.5" dir="ltr"><Mail size={14} />{detail.email}</span>
                  {detail.phone && <span className="inline-flex items-center gap-1.5" dir="ltr"><Phone size={14} />{detail.phone}</span>}
                </div>
                <p className="mt-2 text-xs font-bold text-[var(--text-muted)]">
                  {detail.job?.title ?? "—"} · {formatDate(detail.submitted_at, lang)}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <ScoreBadge score={detail.match_score} aiStatus={detail.ai_status} lang={lang} />
                <AppStatusBadge status={detail.status} lang={lang} />
              </div>
            </div>

            <div className="flex flex-wrap gap-2 border-t border-[var(--border-default)] pt-4">
              {can.review &&
                targets.map((s) => (
                  <button key={s} type="button" disabled={busy !== ""} onClick={() => void moveTo(s)} className={s === "accepted" || s === "shortlisted" ? primaryBtn : ghostBtn}>
                    {targetLabel[s]}
                  </button>
                ))}
              {can.manage && (
                <button type="button" disabled={busy !== ""} onClick={() => void analyze(detail.ai_status === "done")} className={ghostBtn}>
                  {busy === "analyze" ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                  {detail.ai_status === "done" ? t("إعادة التحليل", "Re-analyze") : t("تحليل بالذكاء الاصطناعي", "Analyze with AI")}
                </button>
              )}
              {can.cvDownload && (
                <button type="button" disabled={busy !== ""} onClick={() => void downloadCv()} className={ghostBtn}>
                  <Download size={14} />
                  {t("تحميل السيرة الذاتية", "Download CV")}
                </button>
              )}
            </div>
          </div>
        </section>

        {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}

        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          {/* Tabs */}
          <section className={cardCls}>
            <div className="flex gap-1 overflow-x-auto border-b border-[var(--border-default)] bg-[var(--surface-muted)] px-3 pt-3">
              {tabs.map((x) => (
                <button
                  key={x.key}
                  type="button"
                  onClick={() => setTab(x.key)}
                  className={`shrink-0 rounded-t-xl px-4 py-2.5 text-xs font-black transition ${
                    tab === x.key ? "bg-[var(--surface)] text-[var(--brand-primary)]" : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {x.label}
                </button>
              ))}
            </div>

            <div className="p-5">
              {tab === "overview" && (
                <div className="space-y-6">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <p className="text-xs font-black text-[var(--text-muted)]">{t("البريد الإلكتروني", "Email")}</p>
                      <p className="mt-1 text-sm font-bold" dir="ltr">{detail.email}</p>
                    </div>
                    <div>
                      <p className="text-xs font-black text-[var(--text-muted)]">{t("الجوال", "Phone")}</p>
                      <p className="mt-1 text-sm font-bold" dir="ltr">{detail.phone ?? "—"}</p>
                    </div>
                    <div>
                      <p className="text-xs font-black text-[var(--text-muted)]">LinkedIn</p>
                      {detail.linkedin_url ? (
                        <a href={detail.linkedin_url} target="_blank" rel="noopener noreferrer nofollow" className="mt-1 inline-flex items-center gap-1.5 text-sm font-bold text-[var(--brand-primary)]" dir="ltr">
                          {t("فتح الملف", "Open profile")}
                          <ExternalLink size={13} />
                        </a>
                      ) : (
                        <p className="mt-1 text-sm font-bold">—</p>
                      )}
                    </div>
                    <div>
                      <p className="text-xs font-black text-[var(--text-muted)]">{t("سنوات الخبرة", "Experience")}</p>
                      <p className="mt-1 text-sm font-bold">
                        {profile?.totalExperienceYears != null ? `${profile.totalExperienceYears} ${t("سنة", "years")}` : t("غير متوفر (يظهر بعد التحليل)", "Not available (shown after analysis)")}
                      </p>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-xs font-black text-[var(--text-muted)]">{t("الخبرة (آخر المسميات)", "Experience (recent titles)")}</h3>
                    <div className="mt-2"><List items={profile?.recentTitles ?? []} empty={t("يظهر بعد تحليل السيرة الذاتية.", "Shown after the CV is analyzed.")} /></div>
                  </div>
                  <div>
                    <h3 className="text-xs font-black text-[var(--text-muted)]">{t("التعليم", "Education")}</h3>
                    <div className="mt-2"><List items={profile?.education ?? []} empty={t("يظهر بعد تحليل السيرة الذاتية.", "Shown after the CV is analyzed.")} /></div>
                  </div>
                  <div>
                    <h3 className="text-xs font-black text-[var(--text-muted)]">{t("المهارات", "Skills")}</h3>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {(profile?.skills ?? []).length ? profile!.skills.map((s) => <span key={s} className={chip("brand")}>{s}</span>) : <span className="text-sm font-bold text-[var(--text-muted)]">—</span>}
                    </div>
                  </div>

                  <div>
                    <h3 className="text-xs font-black text-[var(--text-muted)]">{t("إجابات أسئلة الفرز", "Screening answers")}</h3>
                    {detail.screening_answers.length === 0 ? (
                      <p className="mt-2 text-sm font-bold text-[var(--text-muted)]">—</p>
                    ) : (
                      <dl className="mt-2 space-y-3">
                        {detail.screening_answers.map((x) => (
                          <div key={x.questionId} className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-muted)] p-3">
                            <dt className="text-xs font-black text-[var(--text-secondary)]">{x.label}</dt>
                            <dd className="mt-1 text-sm font-bold">
                              {x.answer === "yes" ? t("نعم", "Yes") : x.answer === "no" ? t("لا", "No") : String(x.answer)}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    )}
                  </div>
                </div>
              )}

              {tab === "cv" && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-muted)] p-4">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-black" dir="ltr">{detail.cv_file_name}</p>
                      <p className="mt-1 text-xs font-bold text-[var(--text-muted)]" dir="ltr">{(detail.cv_size_bytes / 1024).toFixed(0)} KB · PDF</p>
                    </div>
                    {can.cvDownload && (
                      <button type="button" disabled={busy !== ""} onClick={() => void downloadCv()} className={primaryBtn}>
                        <Download size={14} />
                        {t("تحميل", "Download")}
                      </button>
                    )}
                  </div>
                  <div>
                    <h3 className="text-xs font-black text-[var(--text-muted)]">{t("النص المستخرج (ما يراه الذكاء الاصطناعي بعد إزالة بيانات الاتصال)", "Extracted text (what the AI reads, contact details removed)")}</h3>
                    {detail.cvTextPreview ? (
                      <pre className="mt-2 max-h-[480px] overflow-auto whitespace-pre-wrap rounded-xl border border-[var(--border-default)] bg-[var(--background)] p-4 text-xs leading-6 text-[var(--text-secondary)]">
                        {detail.cvTextPreview}
                      </pre>
                    ) : (
                      <p className="mt-2 text-sm font-bold text-[var(--text-muted)]">
                        {t("لا يوجد نص قابل للقراءة (ملف ممسوح ضوئيًا). حمّل الملف لقراءته.", "No readable text (scanned file). Download the file to read it.")}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {tab === "ai" &&
                (a ? (
                  <AiTab a={a} lang={lang} />
                ) : (
                  <div className="py-10 text-center">
                    <p className="text-sm font-black">{AI_STATUS_LABELS[lang][detail.ai_status] ?? detail.ai_status}</p>
                    <p className="mx-auto mt-2 max-w-md text-xs font-bold leading-6 text-[var(--text-muted)]">
                      {detail.ai_status === "skipped_quota"
                        ? t("انتهت حصة التحليل الشهرية. تواصل مع إدارة المنصة لزيادتها.", "The monthly analysis quota is used up. Contact the platform admin to raise it.")
                        : detail.ai_status === "failed" && detail.ai_error === "no_text"
                          ? t("السيرة الذاتية ممسوحة ضوئيًا ولا تحتوي نصًا. اقرأها يدويًا.", "The CV is a scanned file without text. Please read it manually.")
                          : t("لم يُحلَّل هذا المرشح بعد.", "This candidate has not been analyzed yet.")}
                    </p>
                    {can.manage && detail.ai_error !== "no_text" && (
                      <button type="button" disabled={busy !== ""} onClick={() => void analyze(false)} className={`${primaryBtn} mt-4`}>
                        {busy === "analyze" ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                        {t("تحليل الآن", "Analyze now")}
                      </button>
                    )}
                  </div>
                ))}

              {tab === "application" && (
                <div className="space-y-6">
                  <dl className="grid gap-4 sm:grid-cols-2">
                    {[
                      [t("الوظيفة", "Job"), detail.job?.title ?? "—"],
                      [t("تاريخ التقديم", "Submitted"), formatDate(detail.submitted_at, lang, true)],
                      [t("الحالة", "Status"), APP_STATUS_LABELS[lang][detail.status]],
                      [t("حالة التحليل", "AI status"), AI_STATUS_LABELS[lang][detail.ai_status] ?? detail.ai_status],
                      [t("الفحص المبدئي للمهارات", "Keyword pre-screen"), detail.prescreen_score !== null ? `${detail.prescreen_score}%` : "—"],
                      [t("عدد محاولات التحليل", "Analysis attempts"), String(detail.ai_attempts)],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <dt className="text-xs font-black text-[var(--text-muted)]">{label}</dt>
                        <dd className="mt-1 text-sm font-bold">{value}</dd>
                      </div>
                    ))}
                  </dl>
                  <div>
                    <h3 className="text-xs font-black text-[var(--text-muted)]">{t("سجل النشاط", "Activity")}</h3>
                    <ol className="mt-3 space-y-3 border-s border-[var(--border-default)] ps-4">
                      {detail.events.map((e) => (
                        <li key={e.id} className="text-sm">
                          <p className="font-black">
                            {EVENT_LABELS[lang][e.event_type] ?? e.event_type}
                            {e.event_type === "status_changed" && e.from_status && e.to_status && (
                              <span className="ms-2 text-xs font-bold text-[var(--text-secondary)]">
                                {APP_STATUS_LABELS[lang][e.from_status as ApplicationStatus]} → {APP_STATUS_LABELS[lang][e.to_status as ApplicationStatus]}
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] font-bold text-[var(--text-muted)]">
                            {formatDate(e.created_at, lang, true)}
                            {e.actorName ? ` · ${e.actorName}` : ""}
                          </p>
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Notes */}
          <section className={`${cardCls} xl:self-start`}>
            <div className={cardHead}>{t("ملاحظات داخلية", "Internal notes")} ({notes.length})</div>
            <div className="space-y-4 p-5">
              <p className="text-[11px] font-bold text-[var(--text-muted)]">{t("لا تظهر للمتقدم أبدًا.", "Never visible to the applicant.")}</p>
              {can.review && (
                <div>
                  <textarea
                    rows={3}
                    maxLength={4000}
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    placeholder={t("أضف ملاحظة...", "Add a note...")}
                    className="block w-full rounded-xl border border-[var(--border-default)] bg-[var(--background)] px-3 py-2.5 text-sm font-medium outline-none focus:border-[var(--brand-primary)]"
                  />
                  <button
                    type="button"
                    disabled={busy !== "" || !noteText.trim()}
                    className={`${primaryBtn} mt-2`}
                    onClick={() =>
                      void run("note", async () => {
                        await api(`/api/recruitment/applications/${id}/notes`, json("POST", { body: noteText }));
                        setNoteText("");
                      })
                    }
                  >
                    {t("إضافة", "Add note")}
                  </button>
                </div>
              )}

              {notes.length === 0 ? (
                <p className="text-sm font-bold text-[var(--text-muted)]">{t("لا توجد ملاحظات.", "No notes yet.")}</p>
              ) : (
                <ul className="space-y-3">
                  {notes.map((n) => (
                    <li key={n.id} className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-muted)] p-3">
                      {editId === n.id ? (
                        <div>
                          <textarea
                            rows={3}
                            value={editText}
                            maxLength={4000}
                            onChange={(e) => setEditText(e.target.value)}
                            className="block w-full rounded-lg border border-[var(--border-default)] bg-[var(--background)] px-3 py-2 text-sm outline-none focus:border-[var(--brand-primary)]"
                          />
                          <div className="mt-2 flex gap-2">
                            <button
                              type="button"
                              className={primaryBtn}
                              disabled={busy !== "" || !editText.trim()}
                              onClick={() =>
                                void run("note", async () => {
                                  await api(`/api/recruitment/applications/${id}/notes/${n.id}`, json("PATCH", { body: editText }));
                                  setEditId("");
                                })
                              }
                            >
                              {t("حفظ", "Save")}
                            </button>
                            <button type="button" className={ghostBtn} onClick={() => setEditId("")}>
                              {t("إلغاء", "Cancel")}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <p className="whitespace-pre-wrap text-sm leading-6">{n.body}</p>
                          <div className="mt-2 flex items-center justify-between gap-2">
                            <p className="text-[11px] font-bold text-[var(--text-muted)]">
                              {n.authorName ?? "—"} · {formatDate(n.created_at, lang, true)}
                              {n.updated_at !== n.created_at ? ` · ${t("معدّلة", "edited")}` : ""}
                            </p>
                            <div className="flex gap-1">
                              {n.canEdit && (
                                <button type="button" aria-label={t("تعديل", "Edit")} onClick={() => { setEditId(n.id); setEditText(n.body); }} className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface)]">
                                  <Pencil size={13} />
                                </button>
                              )}
                              {n.canDelete && (
                                <button
                                  type="button"
                                  aria-label={t("حذف", "Delete")}
                                  onClick={() => {
                                    if (window.confirm(t("حذف هذه الملاحظة؟", "Delete this note?"))) {
                                      void run("note", () => api(`/api/recruitment/applications/${id}/notes/${n.id}`, { method: "DELETE" }));
                                    }
                                  }}
                                  className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--critical)] hover:bg-[var(--surface)]"
                                >
                                  <Trash2 size={13} />
                                </button>
                              )}
                            </div>
                          </div>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}