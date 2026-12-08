"use client";

import { Briefcase, Building2, CalendarClock, MapPin } from "lucide-react";

import {
  EMPLOYMENT_LABELS,
  QUESTION_TYPE_LABELS,
  WORKPLACE_LABELS,
  type PublicJobView,
} from "./jobShared";

const HEADINGS = {
  ar: {
    description: "نبذة عن الوظيفة",
    responsibilities: "المسؤوليات",
    requirements: "المتطلبات",
    qualifications: "المؤهلات",
    skills: "المهارات",
    questions: "أسئلة التقديم",
    required: "إلزامي",
    deadline: "آخر موعد للتقديم",
  },
  en: {
    description: "About the role",
    responsibilities: "Responsibilities",
    requirements: "Requirements",
    qualifications: "Qualifications",
    skills: "Skills",
    questions: "Application questions",
    required: "Required",
    deadline: "Apply before",
  },
} as const;

/** Lines starting with "- " become bullets, everything else a paragraph. */
function RichText({ value }: { value: string }) {
  const blocks: { bullets: boolean; items: string[] }[] = [];
  for (const raw of value.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const bullet = /^[-•*]\s+/.test(line);
    const text = bullet ? line.replace(/^[-•*]\s+/, "") : line;
    const last = blocks[blocks.length - 1];
    if (bullet && last?.bullets) last.items.push(text);
    else blocks.push({ bullets: bullet, items: [text] });
  }

  return (
    <div className="space-y-3 text-sm leading-7 text-[var(--text-secondary)]">
      {blocks.map((block, i) =>
        block.bullets ? (
          <ul key={i} className="list-disc space-y-1.5 ps-5">
            {block.items.map((item, j) => (
              <li key={j}>{item}</li>
            ))}
          </ul>
        ) : (
          <p key={i}>{block.items[0]}</p>
        ),
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-base font-black tracking-tight text-[var(--text-primary)]">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** Shared by the public careers page and the HR preview, so both always look the same. */
export default function JobPostingView({
  job,
  showQuestions = false,
}: {
  job: PublicJobView;
  showQuestions?: boolean;
}) {
  const lang = job.language;
  const h = HEADINGS[lang];
  const deadline = job.expiresAt
    ? new Intl.DateTimeFormat(lang === "ar" ? "ar-SA-u-ca-gregory-nu-latn" : "en-US", {
        dateStyle: "long",
        timeZone: "Asia/Riyadh",
      }).format(new Date(job.expiresAt))
    : null;

  const chip =
    "inline-flex items-center gap-1.5 rounded-lg bg-[var(--surface-muted)] px-3 py-2 text-xs font-bold text-[var(--text-secondary)]";

  return (
    <article className="space-y-7">
      <header>
        {job.organizationName && (
          <p className="flex items-center gap-2 text-sm font-black text-[var(--brand-primary)]">
            <Building2 size={16} />
            {job.organizationName}
          </p>
        )}
        <h1 className="mt-2 text-3xl font-black tracking-tight md:text-4xl">{job.title}</h1>
        <div className="mt-4 flex flex-wrap gap-2">
          {job.location && (
            <span className={chip}>
              <MapPin size={14} />
              {job.location}
            </span>
          )}
          <span className={chip}>
            <Briefcase size={14} />
            {EMPLOYMENT_LABELS[lang][job.employmentType] ?? job.employmentType}
          </span>
          <span className={chip}>{WORKPLACE_LABELS[lang][job.workplaceType] ?? job.workplaceType}</span>
          {deadline && (
            <span className={chip}>
              <CalendarClock size={14} />
              {h.deadline}: {deadline}
            </span>
          )}
        </div>
      </header>

      {job.description && (
        <Section title={h.description}>
          <RichText value={job.description} />
        </Section>
      )}
      {job.responsibilities && (
        <Section title={h.responsibilities}>
          <RichText value={job.responsibilities} />
        </Section>
      )}
      {job.requirements && (
        <Section title={h.requirements}>
          <RichText value={job.requirements} />
        </Section>
      )}
      {job.qualifications && (
        <Section title={h.qualifications}>
          <RichText value={job.qualifications} />
        </Section>
      )}
      {job.skills.length > 0 && (
        <Section title={h.skills}>
          <div className="flex flex-wrap gap-2">
            {job.skills.map((skill) => (
              <span
                key={skill}
                className="rounded-full border border-[var(--border-default)] bg-[var(--brand-subtle)] px-3 py-1.5 text-xs font-black text-[var(--brand-primary)]"
              >
                {skill}
              </span>
            ))}
          </div>
        </Section>
      )}

      {showQuestions && job.screeningQuestions.length > 0 && (
        <Section title={h.questions}>
          <ol className="list-decimal space-y-2 ps-5 text-sm text-[var(--text-secondary)]">
            {job.screeningQuestions.map((q) => (
              <li key={q.id}>
                <span className="font-bold text-[var(--text-primary)]">{q.label}</span>{" "}
                <span className="text-xs">
                  ({QUESTION_TYPE_LABELS[lang][q.type]}
                  {q.required ? ` · ${h.required}` : ""})
                </span>
                {q.options && q.options.length > 0 && (
                  <span className="block text-xs">{q.options.join(" / ")}</span>
                )}
              </li>
            ))}
          </ol>
        </Section>
      )}
    </article>
  );
}