import { useState } from "react";
import { SickFormState } from "./types";

type Kind = "during_shift" | "late_arrival" | "early_leave";

export default function PermissionRequestForm({
  isArabic,
  state,
  onCancel,
  onSuccess,
}: {
  isArabic: boolean;
  state: SickFormState;
  onCancel: () => void;
  onSuccess: (message: string) => void | Promise<void>;
}) {
  const [kind, setKind] = useState<Kind>("during_shift");
  const [date, setDate] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const t = {
    type: isArabic ? "طلب استئذان" : "Permission request",
    kind: isArabic ? "نوع الاستئذان" : "Permission type",
    kinds: {
      during_shift: isArabic ? "استئذان خلال ساعات العمل" : "Permission during work hours",
      late_arrival: isArabic ? "حضور متأخر" : "Late arrival",
      early_leave: isArabic ? "انصراف مبكر" : "Early leave",
    } as Record<Kind, string>,
    date: isArabic ? "التاريخ" : "Date",
    start: isArabic ? "وقت الخروج" : "Leave time",
    end: isArabic ? "وقت العودة" : "Return time",
    arrival: isArabic ? "وقت الحضور" : "Arrival time",
    leave: isArabic ? "وقت الانصراف" : "Leave time",
    reason: isArabic ? "السبب" : "Reason",
    reasonPh: isArabic ? "اكتب السبب..." : "Write the reason...",
    submit: isArabic ? "إرسال الطلب" : "Submit request",
    sending: isArabic ? "جارِ الإرسال..." : "Submitting...",
    cancel: isArabic ? "إلغاء" : "Cancel",
    generic: isArabic ? "تعذر إرسال الطلب." : "Unable to submit the request.",
    submitted: isArabic ? "تم إرسال الطلب" : "Request submitted",
    cancelled: isArabic ? "تم إلغاء النموذج" : "Form cancelled",
  };

  const today = (() => {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  })();

  const needsStart = kind !== "late_arrival";
  const needsEnd = kind !== "early_leave";

  const canSubmit =
    Boolean(date && reason.trim().length >= 3) &&
    (!needsStart || Boolean(startTime)) &&
    (!needsEnd || Boolean(endTime)) &&
    !submitting;

  async function submit() {
    if (!canSubmit) return;
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/employee-experience/requests/permission", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          date,
          startTime: needsStart ? startTime : "",
          endTime: needsEnd ? endTime : "",
          reason,
          locale: isArabic ? "ar" : "en",
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.error ?? t.generic);
      await onSuccess(String(payload.data?.message ?? ""));
    } catch (e) {
      setError(e instanceof Error ? e.message : t.generic);
      setSubmitting(false);
    }
  }

  if (state !== "open") {
    return (
      <div className="mt-3 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5 text-xs text-slate-500">
        {state === "submitted" ? "✅ " : "✕ "}
        {state === "submitted" ? t.submitted : t.cancelled}
      </div>
    );
  }

  /* text-base على الجوال (16px) كي لا يكبّر iOS الصفحة عند التركيز */
  const field =
    "mt-1 block w-full min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2.5 text-base outline-none focus:border-[var(--brand-primary)] focus:bg-white sm:py-2 sm:text-xs";

  return (
    <div className="mt-3 space-y-3 border-t border-slate-100 pt-3">
      <span className="inline-block rounded-md bg-[var(--brand-subtle)] px-2 py-1 text-[10px] font-semibold text-[var(--brand-primary)]">
        {t.type}
      </span>

      <label className="block text-[11px] font-medium text-slate-600">
        {t.kind}
        <select value={kind} onChange={(e) => setKind(e.target.value as Kind)} className={field}>
          {(Object.keys(t.kinds) as Kind[]).map((k) => (
            <option key={k} value={k}>{t.kinds[k]}</option>
          ))}
        </select>
      </label>

      <label className="block text-[11px] font-medium text-slate-600">
        {t.date}
        <input type="date" dir="ltr" min={today} value={date} onChange={(e) => setDate(e.target.value)} className={field} />
      </label>

      {kind === "during_shift" && (
        <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
          <label className="block min-w-0 text-[11px] font-medium text-slate-600">
            {t.start}
            <input type="time" dir="ltr" value={startTime} onChange={(e) => setStartTime(e.target.value)} className={field} />
          </label>
          <label className="block min-w-0 text-[11px] font-medium text-slate-600">
            {t.end}
            <input type="time" dir="ltr" value={endTime} onChange={(e) => setEndTime(e.target.value)} className={field} />
          </label>
        </div>
      )}

      {kind === "late_arrival" && (
        <label className="block text-[11px] font-medium text-slate-600">
          {t.arrival}
          <input type="time" dir="ltr" value={endTime} onChange={(e) => setEndTime(e.target.value)} className={field} />
        </label>
      )}

      {kind === "early_leave" && (
        <label className="block text-[11px] font-medium text-slate-600">
          {t.leave}
          <input type="time" dir="ltr" value={startTime} onChange={(e) => setStartTime(e.target.value)} className={field} />
        </label>
      )}

      <label className="block text-[11px] font-medium text-slate-600">
        {t.reason}
        <textarea rows={2} maxLength={1000} placeholder={t.reasonPh} value={reason}
          onChange={(e) => setReason(e.target.value)} className={`${field} resize-none`} />
      </label>

      {error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-medium text-red-600">
          {error}
        </p>
      )}

      <div className="flex gap-2">
        <button type="button" onClick={submit} disabled={!canSubmit}
          className="min-h-11 flex-1 rounded-xl bg-[var(--brand-primary)] px-3 py-2 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-0 sm:text-xs">
          {submitting ? t.sending : t.submit}
        </button>
        <button type="button" onClick={onCancel} disabled={submitting}
          className="min-h-11 rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40 sm:min-h-0 sm:px-3 sm:text-xs">
          {t.cancel}
        </button>
      </div>
    </div>
  );
}