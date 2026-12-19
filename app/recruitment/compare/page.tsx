"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, Loader2 } from "lucide-react";

import { useLocalization } from "@/components/localization/LocalizationContext";
import { api, Banner } from "@/components/attendance/shared";
import {
  AI_STATUS_LABELS,
  AppStatusBadge,
  CRITERION_LABELS,
  RECOMMENDATION_LABELS,
  ScoreBar,
  scoreTone,
  type ApplicationDetail,
} from "@/components/recruitment/candidateShared";
import type { Lang } from "@/components/recruitment/jobShared";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function Heading({ children }: { children: React.ReactNode }) {
  return <h3 className="text-[11px] font-black text-[var(--text-muted)]">{children}</h3>;
}

function CompareView() {
  const { locale } = useLocalization();
  const ar = locale === "ar";
  const lang: Lang = ar ? "ar" : "en";
  const t = (a: string, e: string) => (ar ? a : e);
  const BackIcon = ar ? ArrowRight : ArrowLeft;

  const ids = (useSearchParams().get("ids") ?? "").split(",").filter((x) => UUID_RE.test(x)).slice(0, 3);
  const key = ids.join(",");

  const [items, setItems] = useState<ApplicationDetail[]>([]);
  const [state, setState] = useState<"loading" | "loaded" | "error">("loading");
  const [error, setError] = useState("");

  useEffect(() => {
    if (ids.length < 2) {
      setState("loaded");
      return;
    }
    let active = true;
    Promise.all(ids.map((id) => api(`/api/recruitment/applications/${id}`)))
      .then((results) => {
        if (!active) return;
        setItems(results.map((r) => r.data as ApplicationDetail));
        setState("loaded");
      })
      .catch((e) => {
        if (!active) return;
        setError(e instanceof Error ? e.message : t("تعذرت المقارنة.", "Unable to compare."));
        setState("error");
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const best = Math.max(0, ...items.map((i) => i.assessment?.overallScore ?? 0));

  return (
    <main
      dir={ar ? "rtl" : "ltr"}
      className="min-h-[calc(100vh-76px)] bg-[var(--background)] px-4 py-5 text-start text-[var(--text-primary)] sm:px-6 lg:px-8"
    >
      <div className="mx-auto max-w-[1540px] space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-black tracking-tight md:text-3xl">{t("مقارنة المرشحين", "Compare candidates")}</h1>
          <Link
            href="/recruitment/candidates"
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface)] px-4 text-xs font-black text-[var(--text-secondary)] hover:border-[var(--brand-primary)]"
          >
            <BackIcon size={14} />
            {t("المرشحون", "Candidates")}
          </Link>
        </div>

        <p className="text-xs font-bold text-[var(--text-muted)]">
          {t("المطابقة بالذكاء الاصطناعي استشارية. اعتمد على مراجعتك للسيرة الذاتية قبل أي قرار.", "AI matching is advisory. Rely on your own review of the CV before any decision.")}
        </p>

        {state === "loading" && (
          <div className="py-16 text-center text-[var(--brand-primary)]"><Loader2 className="mx-auto animate-spin" /></div>
        )}
        {state === "error" && <Banner kind="error">{error}</Banner>}
        {state === "loaded" && ids.length < 2 && (
          <Banner kind="info">{t("اختر من 2 إلى 3 مرشحين من صفحة المرشحين.", "Select 2 to 3 candidates from the Candidates page.")}</Banner>
        )}

        {state === "loaded" && items.length >= 2 && (
          <div className="overflow-x-auto pb-2">
            <div className="grid gap-4" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(300px, 1fr))` }}>
              {items.map((c) => {
                const a = c.assessment;
                const top = a !== null && a.overallScore === best && best > 0;
                return (
                  <article
                    key={c.id}
                    className={`space-y-5 rounded-[24px] border bg-[var(--surface)] p-5 shadow-[var(--shadow-small)] ${top ? "border-[var(--success)]" : "border-[var(--border-default)]"}`}
                  >
                    <header>
                      <Link href={`/recruitment/candidates/${c.id}`} className="text-lg font-black hover:text-[var(--brand-primary)]">
                        {c.full_name}
                      </Link>
                      <p className="mt-1 text-xs font-bold text-[var(--text-muted)]">{c.job?.title ?? "—"}</p>
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <AppStatusBadge status={c.status} lang={lang} />
                        {top && (
                          <span className="rounded-full bg-[var(--success-background)] px-2.5 py-1 text-[11px] font-black text-[var(--success)]">
                            {t("الأعلى مطابقة", "Highest match")}
                          </span>
                        )}
                      </div>
                    </header>

                    {a ? (
                      <>
                        <div className={`rounded-2xl px-4 py-3 text-center text-3xl font-black ${scoreTone(a.overallScore)}`} dir="ltr">
                          {a.overallScore.toFixed(1)}%
                        </div>
                        <p className="text-center text-xs font-black">{RECOMMENDATION_LABELS[lang][a.recommendation]}</p>

                        <div className="space-y-3">
                          {(["skills", "experience", "education", "requirements"] as const).map((k) => (
                            <ScoreBar key={k} label={CRITERION_LABELS[lang][k]} value={a.scores[k]} weight={a.weights[k]} />
                          ))}
                        </div>

                        <div>
                          <Heading>{t("مهارات مثبتة", "Matched skills")}</Heading>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {a.matchedSkills.length ? a.matchedSkills.map((s) => (
                              <span key={s} className="rounded-full bg-[var(--success-background)] px-2.5 py-1 text-xs font-black text-[var(--success)]">{s}</span>
                            )) : <span className="text-sm text-[var(--text-muted)]">—</span>}
                          </div>
                        </div>
                        <div>
                          <Heading>{t("غير مثبتة في السيرة", "Not evidenced")}</Heading>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {a.notEvidencedSkills.length ? a.notEvidencedSkills.map((s) => (
                              <span key={s} className="rounded-full bg-[var(--warning-background)] px-2.5 py-1 text-xs font-black text-[var(--warning)]">{s}</span>
                            )) : <span className="text-sm text-[var(--text-muted)]">—</span>}
                          </div>
                        </div>
                        <div>
                          <Heading>{t("نقاط القوة", "Strengths")}</Heading>
                          <ul className="mt-2 list-disc space-y-1 ps-5 text-sm text-[var(--text-secondary)]">
                            {a.strengths.map((s, i) => <li key={i}>{s}</li>)}
                          </ul>
                        </div>
                        <div>
                          <Heading>{t("فجوات", "Gaps")}</Heading>
                          <ul className="mt-2 list-disc space-y-1 ps-5 text-sm text-[var(--text-secondary)]">
                            {a.gaps.map((s, i) => <li key={i}>{s}</li>)}
                          </ul>
                        </div>
                        <div>
                          <Heading>{t("الخبرة", "Experience")}</Heading>
                          <p className="mt-1 text-sm font-bold">
                            {a.profile.totalExperienceYears != null ? `${a.profile.totalExperienceYears} ${t("سنة", "years")}` : "—"}
                          </p>
                        </div>
                        <div>
                          <Heading>{t("ملخص الذكاء الاصطناعي", "AI summary")}</Heading>
                          <p className="mt-1 text-sm leading-7 text-[var(--text-secondary)]">{a.summary || "—"}</p>
                        </div>
                      </>
                    ) : (
                      <p className="rounded-xl bg-[var(--surface-muted)] p-4 text-center text-sm font-bold text-[var(--text-muted)]">
                        {AI_STATUS_LABELS[lang][c.ai_status] ?? c.ai_status}
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

export default function ComparePage() {
  return (
    <Suspense fallback={null}>
      <CompareView />
    </Suspense>
  );
}