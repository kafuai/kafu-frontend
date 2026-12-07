import type {
  ApplicationStatus,
  Recommendation,
  StoredAssessment,
} from "@/src/enterprise/business/recruitment/types/recruitmentTypes";
import type { Lang } from "./jobShared";

export type { ApplicationStatus, Recommendation, StoredAssessment };

export interface ListItem {
  id: string;
  job_id: string;
  jobTitle: string;
  full_name: string;
  email: string;
  phone: string | null;
  status: ApplicationStatus;
  match_score: number | null;
  ai_status: string;
  prescreen_score: number | null;
  submitted_at: string;
  cv_file_name: string;
}

export interface Capabilities {
  review: boolean;
  cvDownload: boolean;
  manage: boolean;
}

export interface EventItem {
  id: string;
  event_type: string;
  from_status: string | null;
  to_status: string | null;
  actorName: string | null;
  data: Record<string, unknown>;
  created_at: string;
}

export interface AnswerItem {
  questionId: string;
  label: string;
  type: string;
  answer: string | number;
}

export interface ApplicationDetail {
  id: string;
  job_id: string;
  full_name: string;
  email: string;
  phone: string | null;
  linkedin_url: string | null;
  status: ApplicationStatus;
  match_score: number | null;
  ai_status: string;
  ai_error: string | null;
  ai_attempts: number;
  prescreen_score: number | null;
  submitted_at: string;
  cv_file_name: string;
  cv_size_bytes: number;
  screening_answers: AnswerItem[];
  job: { id: string; title: string; language: Lang } | null;
  cvTextPreview: string | null;
  assessment: StoredAssessment | null;
  events: EventItem[];
}

export interface NoteItem {
  id: string;
  body: string;
  authorName: string | null;
  created_at: string;
  updated_at: string;
  canEdit: boolean;
  canDelete: boolean;
}

export const APP_STATUS_LABELS: Record<Lang, Record<ApplicationStatus, string>> = {
  ar: { new: "جديد", reviewed: "تمت المراجعة", shortlisted: "مرشح", accepted: "مقبول", rejected: "مرفوض" },
  en: { new: "New", reviewed: "Reviewed", shortlisted: "Shortlisted", accepted: "Accepted", rejected: "Rejected" },
};

const APP_STATUS_STYLE: Record<ApplicationStatus, string> = {
  new: "bg-[var(--brand-subtle)] text-[var(--brand-primary)]",
  reviewed: "bg-[var(--surface-muted)] text-[var(--text-secondary)]",
  shortlisted: "bg-[var(--warning-background)] text-[var(--warning)]",
  accepted: "bg-[var(--success-background)] text-[var(--success)]",
  rejected: "bg-[var(--critical-background)] text-[var(--critical)]",
};

export const AI_STATUS_LABELS: Record<Lang, Record<string, string>> = {
  ar: {
    not_requested: "لم يُحلَّل",
    pending: "بانتظار التحليل",
    processing: "جارٍ التحليل...",
    done: "تم التحليل",
    failed: "فشل التحليل",
    skipped_quota: "انتهت حصة التحليل",
  },
  en: {
    not_requested: "Not analyzed",
    pending: "Waiting for analysis",
    processing: "Analyzing...",
    done: "Analyzed",
    failed: "Analysis failed",
    skipped_quota: "Monthly quota reached",
  },
};

export const RECOMMENDATION_LABELS: Record<Lang, Record<Recommendation, string>> = {
  ar: { strong_fit: "ملاءمة قوية", potential_fit: "ملاءمة محتملة", weak_fit: "ملاءمة ضعيفة", insufficient_evidence: "أدلة غير كافية" },
  en: { strong_fit: "Strong fit", potential_fit: "Potential fit", weak_fit: "Weak fit", insufficient_evidence: "Insufficient evidence" },
};

export const CRITERION_LABELS: Record<Lang, Record<string, string>> = {
  ar: { skills: "المهارات", experience: "الخبرة", education: "التعليم", requirements: "متطلبات الوظيفة" },
  en: { skills: "Skills", experience: "Experience", education: "Education", requirements: "Job requirements" },
};

export const EVENT_LABELS: Record<Lang, Record<string, string>> = {
  ar: { submitted: "تم التقديم", status_changed: "تغيير الحالة", cv_downloaded: "تحميل السيرة الذاتية", ai_analysis: "تحليل بالذكاء الاصطناعي" },
  en: { submitted: "Application submitted", status_changed: "Status changed", cv_downloaded: "CV downloaded", ai_analysis: "AI analysis" },
};

export const BAND_OPTIONS: Record<Lang, { value: string; label: string }[]> = {
  ar: [
    { value: "", label: "كل الدرجات" },
    { value: "high", label: "80% فأكثر" },
    { value: "good", label: "60% - 79%" },
    { value: "fair", label: "40% - 59%" },
    { value: "low", label: "أقل من 40%" },
    { value: "none", label: "لم يُحلَّل" },
  ],
  en: [
    { value: "", label: "All scores" },
    { value: "high", label: "80% and above" },
    { value: "good", label: "60% - 79%" },
    { value: "fair", label: "40% - 59%" },
    { value: "low", label: "Below 40%" },
    { value: "none", label: "Not analyzed" },
  ],
};

export function scoreTone(score: number): string {
  if (score >= 80) return "bg-[var(--success-background)] text-[var(--success)]";
  if (score >= 60) return "bg-[var(--brand-subtle)] text-[var(--brand-primary)]";
  if (score >= 40) return "bg-[var(--warning-background)] text-[var(--warning)]";
  return "bg-[var(--critical-background)] text-[var(--critical)]";
}

export function barColor(score: number): string {
  if (score >= 80) return "var(--success)";
  if (score >= 60) return "var(--brand-primary)";
  if (score >= 40) return "var(--warning)";
  return "var(--critical)";
}

export function ScoreBadge({ score, aiStatus, lang }: { score: number | null; aiStatus: string; lang: Lang }) {
  if (score !== null) {
    return (
      <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-black ${scoreTone(score)}`} dir="ltr">
        {score.toFixed(1)}%
      </span>
    );
  }
  return (
    <span className="text-[11px] font-bold text-[var(--text-muted)]">
      {AI_STATUS_LABELS[lang][aiStatus] ?? aiStatus}
    </span>
  );
}

export function AppStatusBadge({ status, lang }: { status: ApplicationStatus; lang: Lang }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-black ${APP_STATUS_STYLE[status]}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {APP_STATUS_LABELS[lang][status]}
    </span>
  );
}

export function ScoreBar({ label, value, weight }: { label: string; value: number; weight?: number }) {
  return (
    <div>
      <div className="flex items-center justify-between gap-3 text-xs font-black">
        <span>
          {label}
          {weight !== undefined && <span className="ms-1.5 font-bold text-[var(--text-muted)]">({weight}%)</span>}
        </span>
        <span dir="ltr">{value}</span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--surface-muted)]">
        <div className="h-full rounded-full" style={{ width: `${Math.min(100, value)}%`, background: barColor(value) }} />
      </div>
    </div>
  );
}

export function formatDate(value: string, lang: Lang, withTime = false): string {
  return new Intl.DateTimeFormat(lang === "ar" ? "ar-SA-u-ca-gregory-nu-latn" : "en-US", {
    dateStyle: "medium",
    ...(withTime ? { timeStyle: "short" } : {}),
    timeZone: "Asia/Riyadh",
  }).format(new Date(value));
}