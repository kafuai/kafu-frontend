"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";

import { useLocalization } from "@/components/localization/LocalizationContext";
import { api, Banner } from "@/components/attendance/shared";
import {
  APP_STATUS_LABELS,
  ScoreBadge,
  formatDate,
  type ApplicationStatus,
  type Capabilities,
  type ListItem,
} from "@/components/recruitment/candidateShared";
import type { Lang } from "@/components/recruitment/jobShared";
import {
  ALLOWED_TRANSITIONS,
  APPLICATION_STATUSES,
  canMove,
} from "@/src/enterprise/business/recruitment/utils/applicationStatus";

const LIMIT = 500;

const COLUMN_TONE: Record<ApplicationStatus, string> = {
  new: "var(--brand-primary)",
  reviewed: "var(--text-muted)",
  shortlisted: "var(--warning)",
  accepted: "var(--success)",
  rejected: "var(--critical)",
};

export default function PipelinePage() {
  const { locale } = useLocalization();
  const ar = locale === "ar";
  const lang: Lang = ar ? "ar" : "en";
  const t = (a: string, e: string) => (ar ? a : e);

  const [items, setItems] = useState<ListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [can, setCan] = useState<Capabilities>({ review: false, cvDownload: false, manage: false });
  const [jobs, setJobs] = useState<{ id: string; title: string }[]>([]);
  const [jobId, setJobId] = useState("");
  const [state, setState] = useState<"loading" | "loaded" | "error">("loading");
  const [error, setError] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [dragging, setDragging] = useState<ListItem | null>(null);
  const [over, setOver] = useState<ApplicationStatus | null>(null);

  useEffect(() => {
    api("/api/recruitment/jobs")
      .then((r) => setJobs(((r.data ?? []) as { id: string; title: string }[]).map((j) => ({ id: j.id, title: j.title }))))
      .catch(() => undefined);
  }, []);

  const load = useCallback(async () => {
    const q = new URLSearchParams({ limit: String(LIMIT), sort: "score" });
    if (jobId) q.set("jobId", jobId);
    try {
      const r = await api(`/api/recruitment/applications?${q.toString()}`);
      setItems((r.data ?? []) as ListItem[]);
      setTotal(r.total ?? 0);
      setCan(r.can as Capabilities);
      setState("loaded");
    } catch (e) {
      setError(e instanceof Error ? e.message : t("تعذر تحميل المسار.", "Unable to load the pipeline."));
      setState("error");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function move(item: ListItem, to: ApplicationStatus) {
    if (item.status === to) return;
    if (!canMove(item.status, to)) {
      setMsg({
        kind: "error",
        text: t(
          `لا يمكن نقل المرشح من "${APP_STATUS_LABELS.ar[item.status]}" إلى "${APP_STATUS_LABELS.ar[to]}".`,
          `A candidate cannot move from "${APP_STATUS_LABELS.en[item.status]}" to "${APP_STATUS_LABELS.en[to]}".`,
        ),
      });
      return;
    }
    setMsg(null);
    const previous = items;
    setItems((current) => current.map((i) => (i.id === item.id ? { ...i, status: to } : i))); // optimistic
    try {
      await api(`/api/recruitment/applications/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: to }),
      });
    } catch (e) {
      setItems(previous);
      setMsg({ kind: "error", text: e instanceof Error ? e.message : t("تعذر النقل.", "Unable to move.") });
      await load();
    }
  }

  const byStatus = (status: ApplicationStatus) => items.filter((i) => i.status === status);

  return (
    <main
      dir={ar ? "rtl" : "ltr"}
      className="min-h-[calc(100vh-76px)] bg-[var(--background)] px-4 py-5 text-start text-[var(--text-primary)] sm:px-6 lg:px-8"
    >
      <div className="mx-auto max-w-[1700px] space-y-5">
        <section className="relative overflow-hidden rounded-[28px] border border-[var(--border-default)] bg-[var(--surface)] shadow-[var(--shadow-small)]">
          <div className="absolute inset-y-0 start-0 w-1 bg-[var(--brand-primary)]" />
          <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-6 md:px-8">
            <div>
              <h1 className="text-2xl font-black tracking-tight md:text-3xl">{t("مسار التوظيف", "Recruitment Pipeline")}</h1>
              <p className="mt-2 text-sm font-bold text-[var(--text-secondary)]">
                {can.review
                  ? t("اسحب البطاقة إلى مرحلة أخرى، أو استخدم قائمة «نقل إلى» داخل البطاقة.", 'Drag a card to another stage, or use the "Move to" menu on the card.')
                  : t("عرض فقط. ليس لديك صلاحية نقل المرشحين.", "View only. You do not have permission to move candidates.")}
              </p>
            </div>
            <select
              value={jobId}
              onChange={(e) => setJobId(e.target.value)}
              className="h-11 min-w-[220px] rounded-xl border border-[var(--border-default)] bg-[var(--background)] px-3 text-sm font-bold outline-none focus:border-[var(--brand-primary)]"
            >
              <option value="">{t("كل الوظائف", "All jobs")}</option>
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title}
                </option>
              ))}
            </select>
          </div>
        </section>

        {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
        {state === "error" && <Banner kind="error">{error}</Banner>}
        {state === "loaded" && total > LIMIT && (
          <Banner kind="info">
            {t(`يعرض أول ${LIMIT} من ${total} طلب. اختر وظيفة لتضييق النتائج.`, `Showing the first ${LIMIT} of ${total} applications. Pick a job to narrow it down.`)}
          </Banner>
        )}

        {state === "loading" ? (
          <div className="py-16 text-center text-[var(--brand-primary)]"><Loader2 className="mx-auto animate-spin" /></div>
        ) : (
          <div className="overflow-x-auto pb-3">
            <div className="grid min-w-[1300px] grid-cols-5 gap-4">
              {APPLICATION_STATUSES.map((status) => {
                const cards = byStatus(status);
                const droppable = dragging !== null && can.review && dragging.status !== status && canMove(dragging.status, status);
                return (
                  <section
                    key={status}
                    onDragOver={(e) => {
                      if (droppable) {
                        e.preventDefault();
                        setOver(status);
                      }
                    }}
                    onDragLeave={() => setOver((o) => (o === status ? null : o))}
                    onDrop={(e) => {
                      e.preventDefault();
                      setOver(null);
                      if (dragging) void move(dragging, status);
                      setDragging(null);
                    }}
                    className={`flex max-h-[75vh] flex-col rounded-[22px] border bg-[var(--surface-muted)] transition ${
                      over === status ? "border-[var(--brand-primary)] ring-2 ring-[var(--brand-primary)]/30" : "border-[var(--border-default)]"
                    } ${dragging && !droppable && dragging.status !== status ? "opacity-50" : ""}`}
                  >
                    <header className="flex items-center justify-between gap-2 border-b border-[var(--border-default)] px-4 py-3" style={{ borderTop: `3px solid ${COLUMN_TONE[status]}`, borderRadius: "22px 22px 0 0" }}>
                      <h2 className="text-sm font-black">{APP_STATUS_LABELS[lang][status]}</h2>
                      <span className="rounded-full bg-[var(--surface)] px-2.5 py-0.5 text-[11px] font-black">{cards.length}</span>
                    </header>

                    <div className="flex-1 space-y-3 overflow-y-auto p-3">
                      {cards.length === 0 && (
                        <p className="px-2 py-8 text-center text-xs font-bold text-[var(--text-muted)]">{t("لا يوجد مرشحون", "No candidates")}</p>
                      )}
                      {cards.map((item) => (
                        <article
                          key={item.id}
                          draggable={can.review}
                          onDragStart={() => setDragging(item)}
                          onDragEnd={() => {
                            setDragging(null);
                            setOver(null);
                          }}
                          className={`rounded-2xl border border-[var(--border-default)] bg-[var(--surface)] p-3.5 shadow-[var(--shadow-small)] ${can.review ? "cursor-grab active:cursor-grabbing" : ""}`}
                        >
                          <Link href={`/recruitment/candidates/${item.id}`} className="block truncate text-sm font-black hover:text-[var(--brand-primary)]">
                            {item.full_name}
                          </Link>
                          {!jobId && <p className="mt-1 truncate text-[11px] font-bold text-[var(--text-muted)]">{item.jobTitle}</p>}
                          <div className="mt-3 flex items-center justify-between gap-2">
                            <ScoreBadge score={item.match_score} aiStatus={item.ai_status} lang={lang} />
                            <span className="text-[10px] font-bold text-[var(--text-muted)]">{formatDate(item.submitted_at, lang)}</span>
                          </div>
                          {can.review && ALLOWED_TRANSITIONS[item.status].length > 0 && (
                            <select
                              aria-label={t("نقل إلى", "Move to")}
                              value=""
                              onChange={(e) => e.target.value && void move(item, e.target.value as ApplicationStatus)}
                              className="mt-3 h-8 w-full rounded-lg border border-[var(--border-default)] bg-[var(--background)] px-2 text-[11px] font-black text-[var(--text-secondary)] outline-none focus:border-[var(--brand-primary)]"
                            >
                              <option value="">{t("نقل إلى...", "Move to...")}</option>
                              {ALLOWED_TRANSITIONS[item.status].map((s) => (
                                <option key={s} value={s}>
                                  {APP_STATUS_LABELS[lang][s]}
                                </option>
                              ))}
                            </select>
                          )}
                        </article>
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}