"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useParams } from "next/navigation";
import { CheckCircle2, FileText, Loader2, ShieldAlert } from "lucide-react";

import JobPostingView from "@/components/recruitment/JobPostingView";
import type { PublicJobView, Question } from "@/components/recruitment/jobShared";

const MAX_CV_BYTES = 4 * 1024 * 1024;

/* Public page: independent of the app's localization. The language is the job's own language. */
const COPY = {
  ar: {
    loading: "جارٍ التحميل...",
    notFound: "هذه الوظيفة غير متاحة أو لم تعد تستقبل طلبات.",
    loadError: "تعذر تحميل الوظيفة. حاول مرة أخرى.",
    applyTitle: "التقديم على الوظيفة",
    fullName: "الاسم الكامل",
    email: "البريد الإلكتروني",
    phone: "رقم الجوال",
    linkedin: "رابط لينكدإن",
    optional: "اختياري",
    cv: "السيرة الذاتية (PDF)",
    cvHint: "ملف PDF فقط، حتى 4 ميجابايت.",
    chooseFile: "اختر ملفًا",
    questions: "أسئلة إضافية",
    yes: "نعم",
    no: "لا",
    select: "اختر...",
    submit: "إرسال الطلب",
    submitting: "جارٍ الإرسال...",
    successTitle: "تم استلام طلبك",
    successText: "شكرًا لتقدمك. سنراجع طلبك ونتواصل معك عند الحاجة.",
    reqField: "هذا الحقل مطلوب.",
    fileType: "يُقبل ملف PDF فقط.",
    fileSize: "حجم الملف كبير جدًا (الحد الأقصى 4 ميجابايت).",
    fileMissing: "أرفق سيرتك الذاتية.",
    failed: "حدث خطأ. حاول مرة أخرى.",
  },
  en: {
    loading: "Loading...",
    notFound: "This job is unavailable or no longer accepting applications.",
    loadError: "Unable to load the job. Please try again.",
    applyTitle: "Apply for this job",
    fullName: "Full name",
    email: "Email address",
    phone: "Phone number",
    linkedin: "LinkedIn profile",
    optional: "optional",
    cv: "CV (PDF)",
    cvHint: "PDF only, up to 4 MB.",
    chooseFile: "Choose a file",
    questions: "Additional questions",
    yes: "Yes",
    no: "No",
    select: "Select...",
    submit: "Submit application",
    submitting: "Submitting...",
    successTitle: "Application received",
    successText: "Thank you for applying. We will review your application and get in touch if needed.",
    reqField: "This field is required.",
    fileType: "Only PDF files are accepted.",
    fileSize: "The file is too large (max 4 MB).",
    fileMissing: "Please attach your CV.",
    failed: "Something went wrong. Please try again.",
  },
} as const;

const inputCls =
  "mt-1.5 block h-11 w-full rounded-xl border border-[var(--border-default)] bg-[var(--background)] px-3 text-sm font-bold text-[var(--text-primary)] outline-none transition placeholder:text-[var(--text-muted)] focus:border-[var(--brand-primary)] focus:bg-[var(--surface)]";
const labelCls = "block text-xs font-black text-[var(--text-secondary)]";

export default function CareersJobPage() {
  const params = useParams<{ orgSlug: string; jobSlug: string }>();
  const orgSlug = params.orgSlug;
  const jobSlug = params.jobSlug;

  const [state, setState] = useState<"loading" | "ready" | "notfound" | "error">("loading");
  const [job, setJob] = useState<PublicJobView | null>(null);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [linkedin, setLinkedin] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [website, setWebsite] = useState(""); // honeypot
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await fetch(
          `/api/careers/${encodeURIComponent(orgSlug)}/${encodeURIComponent(jobSlug)}`,
          { cache: "no-store" },
        );
        if (!active) return;
        if (response.status === 404) return setState("notfound");
        if (!response.ok) return setState("error");
        const payload = await response.json();
        setJob(payload.data as PublicJobView);
        setState("ready");
      } catch {
        if (active) setState("error");
      }
    })();
    return () => {
      active = false;
    };
  }, [orgSlug, jobSlug]);

  const lang = job?.language ?? "en";
  const c = COPY[lang];
  const dir = lang === "ar" ? "rtl" : "ltr";

  function validate(current: PublicJobView): string {
    if (!fullName.trim() || !email.trim() || !phone.trim()) return c.reqField;
    if (current.linkedinField === "required" && !linkedin.trim()) return c.reqField;
    if (!file) return c.fileMissing;
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) return c.fileType;
    if (file.size > MAX_CV_BYTES) return c.fileSize;
    for (const q of current.screeningQuestions) {
      if (q.required && !(answers[q.id] ?? "").trim()) return `${c.reqField} ${q.label}`;
    }
    return "";
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!job || submitting) return;

    const problem = validate(job);
    if (problem) return setError(problem);

    setError("");
    setSubmitting(true);
    try {
      const body = new FormData();
      body.set("fullName", fullName);
      body.set("email", email);
      body.set("phone", phone);
      if (job.linkedinField !== "hidden") body.set("linkedin", linkedin);
      body.set("cv", file as File);
      body.set(
        "answers",
        JSON.stringify(
          job.screeningQuestions
            .filter((q) => (answers[q.id] ?? "").trim() !== "")
            .map((q) => ({ questionId: q.id, answer: answers[q.id] })),
        ),
      );
      body.set("website", website);

      const response = await fetch(
        `/api/careers/${encodeURIComponent(orgSlug)}/${encodeURIComponent(jobSlug)}/apply`,
        { method: "POST", body },
      );
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || c.failed);
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : c.failed);
    } finally {
      setSubmitting(false);
    }
  }

  const setAnswer = (id: string, value: string) => setAnswers((a) => ({ ...a, [id]: value }));

  function renderQuestion(q: Question) {
    const label = (
      <>
        {q.label}
        {!q.required && <span className="ms-1 font-medium text-[var(--text-muted)]">({c.optional})</span>}
      </>
    );

    if (q.type === "yes_no") {
      return (
        <fieldset key={q.id}>
          <legend className={labelCls}>{label}</legend>
          <div className="mt-2 flex gap-3">
            {(["yes", "no"] as const).map((value) => (
              <label
                key={value}
                className={`flex cursor-pointer items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-bold transition ${
                  answers[q.id] === value
                    ? "border-[var(--brand-primary)] bg-[var(--brand-subtle)] text-[var(--brand-primary)]"
                    : "border-[var(--border-default)] bg-[var(--background)] text-[var(--text-secondary)]"
                }`}
              >
                <input
                  type="radio"
                  name={`q-${q.id}`}
                  className="accent-[var(--brand-primary)]"
                  checked={answers[q.id] === value}
                  onChange={() => setAnswer(q.id, value)}
                />
                {value === "yes" ? c.yes : c.no}
              </label>
            ))}
          </div>
        </fieldset>
      );
    }

    return (
      <label key={q.id} className={labelCls}>
        {label}
        {q.type === "text" ? (
          <textarea
            rows={3}
            maxLength={1000}
            value={answers[q.id] ?? ""}
            onChange={(e) => setAnswer(q.id, e.target.value)}
            className="mt-1.5 block w-full rounded-xl border border-[var(--border-default)] bg-[var(--background)] px-3 py-2.5 text-sm font-bold text-[var(--text-primary)] outline-none focus:border-[var(--brand-primary)]"
          />
        ) : q.type === "number" ? (
          <input
            type="number"
            dir="ltr"
            value={answers[q.id] ?? ""}
            onChange={(e) => setAnswer(q.id, e.target.value)}
            className={inputCls}
          />
        ) : (
          <select value={answers[q.id] ?? ""} onChange={(e) => setAnswer(q.id, e.target.value)} className={inputCls}>
            <option value="">{c.select}</option>
            {(q.options ?? []).map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        )}
      </label>
    );
  }

  if (state === "loading") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[var(--background)] text-[var(--brand-primary)]">
        <Loader2 className="h-8 w-8 animate-spin" />
      </main>
    );
  }

  if (state !== "ready" || !job) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[var(--background)] px-6 text-center">
        <div>
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--surface-muted)] text-[var(--text-muted)]">
            <ShieldAlert size={22} />
          </span>
          <p className="mt-4 text-base font-black text-[var(--text-primary)]">
            {state === "notfound" ? COPY.en.notFound : COPY.en.loadError}
          </p>
          <p dir="rtl" className="mt-2 text-sm font-bold text-[var(--text-secondary)]">
            {state === "notfound" ? COPY.ar.notFound : COPY.ar.loadError}
          </p>
        </div>
      </main>
    );
  }

  return (
    <main
      dir={dir}
      lang={lang}
      className="min-h-screen bg-[var(--background)] px-4 py-8 text-start text-[var(--text-primary)] sm:px-6"
    >
      <div className="mx-auto max-w-3xl space-y-6">
        <section className="rounded-[28px] border border-[var(--border-default)] bg-[var(--surface)] p-6 shadow-[var(--shadow-small)] md:p-8">
          <JobPostingView job={job} />
        </section>

        <section className="rounded-[28px] border border-[var(--border-default)] bg-[var(--surface)] shadow-[var(--shadow-small)]">
          {done ? (
            <div className="p-10 text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--success-background)] text-[var(--success)]">
                <CheckCircle2 size={26} />
              </span>
              <h2 className="mt-4 text-xl font-black">{c.successTitle}</h2>
              <p className="mx-auto mt-2 max-w-md text-sm leading-7 text-[var(--text-secondary)]">{c.successText}</p>
            </div>
          ) : (
            <form onSubmit={onSubmit} noValidate className="space-y-5 p-6 md:p-8">
              <h2 className="text-lg font-black tracking-tight">{c.applyTitle}</h2>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className={labelCls}>
                  {c.fullName}
                  <input value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={200} autoComplete="name" className={inputCls} />
                </label>
                <label className={labelCls}>
                  {c.email}
                  <input type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" className={inputCls} />
                </label>
                <label className={labelCls}>
                  {c.phone}
                  <input type="tel" dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" className={inputCls} />
                </label>
                {job.linkedinField !== "hidden" && (
                  <label className={labelCls}>
                    {c.linkedin}
                    {job.linkedinField === "optional" && (
                      <span className="ms-1 font-medium text-[var(--text-muted)]">({c.optional})</span>
                    )}
                    <input
                      dir="ltr"
                      value={linkedin}
                      onChange={(e) => setLinkedin(e.target.value)}
                      placeholder="linkedin.com/in/..."
                      className={inputCls}
                    />
                  </label>
                )}
              </div>

              <div>
                <p className={labelCls}>{c.cv}</p>
                <label className="mt-1.5 flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--background)] px-4 py-3.5 transition hover:border-[var(--brand-primary)]">
                  <FileText size={18} className="shrink-0 text-[var(--brand-primary)]" />
                  <span className="min-w-0 flex-1 truncate text-sm font-bold text-[var(--text-secondary)]">
                    {file ? file.name : c.chooseFile}
                  </span>
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    className="sr-only"
                    onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  />
                </label>
                <p className="mt-1.5 text-[11px] font-bold text-[var(--text-muted)]">{c.cvHint}</p>
              </div>

              {job.screeningQuestions.length > 0 && (
                <div className="space-y-4 border-t border-[var(--border-default)] pt-5">
                  <h3 className="text-sm font-black">{c.questions}</h3>
                  {job.screeningQuestions.map(renderQuestion)}
                </div>
              )}

              {/* Honeypot: invisible to people, bots fill it. */}
              <input
                name="website"
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                className="absolute h-0 w-0 opacity-0"
                style={{ left: "-9999px" }}
              />

              {error && (
                <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-[var(--critical-background)] px-4 py-3 text-sm font-bold text-[var(--critical)]">
                  <ShieldAlert size={16} className="mt-0.5 shrink-0" />
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] text-sm font-black text-white transition hover:opacity-90 disabled:opacity-50"
              >
                {submitting && <Loader2 size={16} className="animate-spin" />}
                {submitting ? c.submitting : c.submit}
              </button>
            </form>
          )}
        </section>
      </div>
    </main>
  );
}