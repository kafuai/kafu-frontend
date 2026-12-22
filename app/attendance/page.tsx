"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle, CalendarClock, CheckCircle2, Clock, FilePenLine, LoaderCircle, LogIn, LogOut, MapPin, X,
} from "lucide-react";
import { useLocalization } from "@/components/localization/LocalizationContext";
import {
  api, fmtDay, fmtMinutes, fmtMoney, fmtTime, shiftDate, StatusBadge, todayKey,
} from "@/components/attendance/shared";

/* ------------------------------ constants ------------------------------ */

const TYPES = ["missed_check_in", "missed_check_out", "time_change", "dispute_late", "dispute_absence", "excuse"] as const;
const OPEN_PROPOSAL = ["needs_review", "in_review", "needs_extra_approval", "apply_failed"];
const FIXABLE_STATUSES = ["late", "early_leave", "late_early_leave", "incomplete", "possible_absence", "absent_confirmed"];

const labelCls = "block text-xs font-black text-[var(--text-secondary)]";
/* text-base على الجوال (16px) كي لا يكبّر iOS الصفحة عند التركيز على الحقل */
const inputCls =
  "mt-1 block h-12 w-full rounded-xl border border-[var(--border-default)] bg-[var(--background)] px-3 text-base font-bold text-[var(--text-primary)] outline-none transition placeholder:text-[var(--text-muted)] focus:border-[var(--brand-primary)] focus:bg-[var(--surface)] sm:h-11 sm:text-sm";
const primaryBtn =
  "inline-flex h-14 items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] px-4 text-sm font-black text-white transition hover:opacity-90 active:opacity-80 disabled:cursor-not-allowed disabled:opacity-50 sm:h-12 sm:px-6";
const secondaryBtn =
  "inline-flex h-14 items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface)] px-4 text-sm font-black text-[var(--text-secondary)] transition hover:border-[var(--brand-primary)] hover:bg-[var(--brand-subtle)] active:bg-[var(--brand-subtle)] disabled:cursor-not-allowed disabled:opacity-50 sm:h-12 sm:px-6";

function getPosition(): Promise<GeolocationPosition | null> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition((p) => resolve(p), () => resolve(null), {
      enableHighAccuracy: true, timeout: 10_000, maximumAge: 0,
    });
  });
}

const post = (url: string, body: unknown) =>
  api(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

const EMPTY_FIX = (date: string) => ({
  type: "missed_check_in", workDate: date, inDate: date, inTime: "", outDate: date, outTime: "", reason: "",
});

/* -------------------------------- page -------------------------------- */

export default function AttendancePage() {
  const { locale } = useLocalization();
  const isArabic = locale === "ar";

  const copy = isArabic
    ? {
        badge: "ATTENDANCE", badgeSub: "حضوري",
        heroTitle: "الحضور والانصراف",
        heroText: "سجّل حضورك وانصرافك، وتابع سجل دوامك وخصوماتك، وقدّم طلب تصحيح عند الحاجة.",
        chips: ["تسجيل بوقت الخادم", "سجلّك أنت فقط", "طلبات تصحيح موثّقة"],
        todayTitle: "دوام اليوم", shift: "الوردية", place: "موقع العمل", noPlace: "بدون تقييد جغرافي",
        remote: "العمل عن بُعد مسموح", state: "الحالة", inAt: "وقت الحضور", outAt: "وقت الانصراف",
        worked: "ساعات العمل", lateBy: "تأخير (دقيقة)", nowLabel: "الوقت الآن",
        checkIn: "تسجيل الحضور", checkOut: "تسجيل الانصراف", locating: "جارٍ تحديد موقعك...",
        okIn: "تم تسجيل حضورك بنجاح.", okOut: "تم تسجيل انصرافك بنجاح.",
        nextShift: "الوردية القادمة", recentShift: "آخر دوام",
        blocked: {
          no_assignment: "لم يتم إسناد وردية لك بعد. تواصل مع الموارد البشرية.",
          no_active_shift: "لا توجد وردية فعالة الآن.",
          official_holiday: "اليوم إجازة رسمية في الشركة.",
          on_leave: "لديك إجازة معتمدة اليوم.",
          location_inactive: "موقع العمل المرتبط بورديتك معطّل.",
        } as Record<string, string>,
        earlyTitle: "تأكيد الانصراف المبكر",
        earlyText: (end: string, mins: number) =>
          `ينتهي دوامك الساعة ${end}، وتبقّى ${mins} دقيقة. تسجيل الانصراف الآن سيُحتسب انصرافًا مبكرًا، وقد يُنشأ مقترح خصم حسب سياسة الشركة يراجعه الموارد البشرية قبل أي أثر على الراتب.`,
        earlyNote: "إذا كان لديك عذر، يمكنك تقديم طلب تصحيح أو عذر بعد الانصراف.",
        earlyConfirm: "تأكيد الانصراف", earlyCancel: "البقاء في الدوام",
        statAttended: "أيام حضرتها", statAttendedNote: "أيام لها وقت حضور في الشهر",
        statLate: "أيام التأخير", statLateNote: "تأخير مسجّل خلال الشهر",
        statLateMin: "دقائق التأخير", statLateMinNote: "إجمالي الشهر",
        statDed: "خصومات مفتوحة", statDedNote: "بانتظار قرار الموارد البشرية",
        recordsTitle: "سجل حضوري", month: "الشهر", fix: "طلب تصحيح",
        colDate: "التاريخ", colShift: "الوردية", colStatus: "الحالة", colIn: "الحضور", colOut: "الانصراف",
        colLate: "تأخير (د)", colEarly: "مبكر (د)", colWorked: "ساعات العمل", colDed: "الخصم", colAction: "",
        noRecords: "لا توجد سجلات في هذا الشهر.", futureMonth: "لا توجد سجلات لشهر مستقبلي.",
        runningLate: "تأخير جارٍ: لم تسجّل حضورك بعد",
        dedTitle: "خصوماتي", dedEmpty: "لا توجد خصومات في هذا الشهر.", awaiting: "بانتظار تحديد المبلغ",
        incident: { late: "تأخير", early_leave: "انصراف مبكر", absence: "غياب", permission: "الاستئذان" } as Record<string, string>,
        minShort: "د",
        fixesTitle: "طلبات التصحيح", fixesEmpty: "لم تقدّم أي طلب تصحيح.", cancelReq: "إلغاء الطلب",
        modalTitle: "تقديم طلب تصحيح", modalText: "عبّئ بيانات الطلب. سيصل إلى الموارد البشرية للمراجعة، ولن يتغير سجلّك الأصلي.",
        fixType: "نوع الطلب", fixDate: "تاريخ الدوام", fixInDate: "تاريخ الحضور", fixIn: "وقت الحضور الصحيح",
        fixOutDate: "تاريخ الانصراف", fixOut: "وقت الانصراف الصحيح", reason: "السبب",
        reasonPh: "اشرح سبب الطلب...", submit: "إرسال الطلب", sending: "جارٍ الإرسال...", close: "إغلاق",
        fixSent: "تم إرسال طلب التصحيح.", cancelled: "تم إلغاء الطلب.",
        typeHint: {
          missed_check_in: "حدّد الوقت الذي وصلت فيه فعليًا.", missed_check_out: "حدّد الوقت الذي انصرفت فيه فعليًا.",
          time_change: "حدّد الوقت/الأوقات الصحيحة (واحد على الأقل).",
          dispute_late: "اشرح سبب اعتراضك على التأخير.", dispute_absence: "اشرح سبب اعتراضك على الغياب.",
          excuse: "اذكر عذرك للتأخير أو الغياب.",
        } as Record<string, string>,
        types: {
          missed_check_in: "نسيت تسجيل الحضور", missed_check_out: "نسيت تسجيل الانصراف", time_change: "تعديل وقت",
          dispute_late: "اعتراض على التأخير", dispute_absence: "اعتراض على الغياب", excuse: "تسجيل عذر", 
        } as Record<string, string>,
        loadingTitle: "جارٍ تحميل حضورك", loadingText: "يتم جلب دوام اليوم وسجلّك.",
        errorTitle: "تعذر تحميل البيانات", retry: "إعادة المحاولة",
        lateCheckoutTitle: "انتهى دوامك ولم تسجّل انصرافك",
        device_only: "ورديتك مرتبطة بجهاز البصمة، سجّل حضورك وانصرافك عبر الجهاز.",
        lateCheckoutText: (time: string) =>
          `يمكنك تسجيل الانصراف الآن حتى الساعة ${time}. سيُتحقق من موقعك عند التسجيل، وبعد هذا الوقت ستحتاج إلى تقديم طلب تصحيح.`,
      }
    : {
        badge: "ATTENDANCE", badgeSub: "My attendance",
        heroTitle: "Attendance",
        heroText: "Check in and out, follow your attendance record and deductions, and submit a correction request when needed.",
        chips: ["Server-time check-ins", "Your records only", "Documented corrections"],
        todayTitle: "Today's shift", shift: "Shift", place: "Work location", noPlace: "No geographic restriction",
        remote: "Remote work allowed", state: "Status", inAt: "Check-in", outAt: "Check-out",
        worked: "Worked hours", lateBy: "Late (min)", nowLabel: "Current time",
        checkIn: "Check in", checkOut: "Check out", locating: "Getting your location...",
        okIn: "You have checked in successfully.", okOut: "You have checked out successfully.",
        nextShift: "Next shift", recentShift: "Last shift",
        blocked: {
          no_assignment: "No shift has been assigned to you yet. Contact the owner.",
          no_active_shift: "There is no active shift right now.",
          official_holiday: "Today is an official company holiday.",
          on_leave: "You have an approved leave today.",
          location_inactive: "The work location linked to your shift is disabled.",
        } as Record<string, string>,
        earlyTitle: "Confirm early check-out",
        earlyText: (end: string, mins: number) =>
          `Your shift ends at ${end}, with ${mins} minute(s) remaining. Checking out now will count as an early leave, and a deduction proposal may be created per company policy for the owner to review before any payroll effect.`,
        earlyNote: "If you have an excuse, you can submit a correction or excuse request after checking out.",
        earlyConfirm: "Confirm check-out", earlyCancel: "Stay on shift",
        statAttended: "Days attended", statAttendedNote: "Days with a check-in this month",
        statLate: "Late days", statLateNote: "Recorded lateness this month",
        statLateMin: "Late minutes", statLateMinNote: "Month total",
        statDed: "Open deductions", statDedNote: "Awaiting the owner's decision",
        recordsTitle: "My attendance record", month: "Month", fix: "Request correction",
        colDate: "Date", colShift: "Shift", colStatus: "Status", colIn: "In", colOut: "Out",
        colLate: "Late (min)", colEarly: "Early (min)", colWorked: "Worked", colDed: "Deduction", colAction: "",
        noRecords: "No records this month.", futureMonth: "No records for a future month.",
        runningLate: "Running lateness: you have not checked in yet",
        dedTitle: "My deductions", dedEmpty: "No deductions this month.", awaiting: "Amount pending",
        incident: { late: "Late", early_leave: "Early leave", absence: "Absence", permission: "Permission" } as Record<string, string>,
        minShort: "min",
        fixesTitle: "Correction requests", fixesEmpty: "You have not submitted any correction request.", cancelReq: "Cancel request",
        modalTitle: "Submit a correction request", modalText: "Fill in the request details. It goes to the owner for review and your original record stays unchanged.",
        fixType: "Request type", fixDate: "Shift date", fixInDate: "Check-in date", fixIn: "Correct check-in time",
        fixOutDate: "Check-out date", fixOut: "Correct check-out time", reason: "Reason",
        reasonPh: "Explain the reason for your request...", submit: "Submit request", sending: "Submitting...", close: "Close",
        fixSent: "Correction request sent.", cancelled: "Request cancelled.",
        typeHint: {
          missed_check_in: "Enter the time you actually arrived.", missed_check_out: "Enter the time you actually left.",
          time_change: "Enter the correct time(s) (at least one).",
          dispute_late: "Explain why you dispute the lateness.", dispute_absence: "Explain why you dispute the absence.",
          excuse: "State your excuse for the lateness or absence.",
        } as Record<string, string>,
        device_only: "Your shift uses the fingerprint device. Check in and out on the device.",
        types: {
          missed_check_in: "Forgot to check in", missed_check_out: "Forgot to check out", time_change: "Time change",
          dispute_late: "Dispute lateness", dispute_absence: "Dispute absence", excuse: "Submit an excuse",
        } as Record<string, string>,
        loadingTitle: "Loading your attendance", loadingText: "Fetching today's shift and your record.",
        errorTitle: "Unable to load data", retry: "Retry",
        lateCheckoutTitle: "Your shift ended and you have not checked out",
        lateCheckoutText: (time: string) =>
          `You can still check out until ${time}. Your location will be verified, and after that you will need to submit a correction request.`,
      };

  const [today, setToday] = useState<any>(null);
  const [records, setRecords] = useState<any[]>([]);
  const [proposals, setProposals] = useState<any[]>([]);
  const [fixes, setFixes] = useState<any[]>([]);
  const [month, setMonth] = useState(todayKey().slice(0, 7));
  const [state, setState] = useState<"loading" | "loaded" | "error">("loading");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "error" | "info"; text: string } | null>(null);
  const [confirmOut, setConfirmOut] = useState<{ end: string; mins: number } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [fixOpen, setFixOpen] = useState(false);
  const [fx, setFx] = useState(EMPTY_FIX(todayKey()));
  const [fxBusy, setFxBusy] = useState(false);
  const [fxError, setFxError] = useState("");

  const keyRef = useRef<string | null>(null);

  // نطاق الشهر المختار
  const range = useMemo(() => {
    const [y, m] = month.split("-").map(Number);
    const from = `${month}-01`;
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const end = `${month}-${String(last).padStart(2, "0")}`;
    const to = end < todayKey() ? end : todayKey();
    return { from, to, future: to < from };
  }, [month]);

  const load = useCallback(async () => {
    try {
      const [todayResult, rec, props, corr] = await Promise.allSettled([
        api("/api/attendance/today"),
        range.future
          ? Promise.resolve({ data: [] })
          : api(`/api/attendance/my?from=${range.from}&to=${range.to}`),
        api("/api/attendance/proposals"),
        api("/api/attendance/corrections"),
      ]);

      if (todayResult.status === "rejected") throw todayResult.reason;
      if (rec.status === "rejected") throw rec.reason;

      const t = todayResult.value;
      const uid = t.userId as string;

      setToday(t);
      setRecords((rec.value as any).data ?? []);

      // حتى لو كان المستخدم owner: نعرض له سجلّه هو فقط
      if (props.status === "fulfilled") {
        setProposals(
          ((props.value as any).data ?? []).filter(
            (p: any) => p.user_id === uid
          )
        );
      }

      if (corr.status === "fulfilled") {
        setFixes(
          ((corr.value as any).data ?? []).filter(
            (c: any) => c.user_id === uid
          )
        );
      }

      setState("loaded");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
      setState("error");
    }
  }, [range.from, range.to, range.future]);

  useEffect(() => {
    void load();
    // لا نحدّث والتبويب مخفي (توفير بطارية/بيانات الجوال)
    const i = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 30_000);
    // تحديث فوري عند الرجوع للتطبيق (الجوال يوقف التايمر بالخلفية)
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(i);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  useEffect(() => {
    const i = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(i);
  }, []);

  // إغلاق النوافذ بـ Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setConfirmOut(null);
      setFixOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // منع تمرير الصفحة خلف النوافذ
  useEffect(() => {
    if (!confirmOut && !fixOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [confirmOut, fixOpen]);

  /* ----------------------------- clock actions ----------------------------- */

  async function clock(eventType: "check_in" | "check_out") {
    setBusy(true);
    setMsg(null);
    try {
      // نفس المفتاح عند إعادة المحاولة بعد انقطاع الشبكة، ويُصفَّر عند النجاح 
      if (!keyRef.current) {
        const bytes = new Uint8Array(16);
        crypto.getRandomValues(bytes);

        // Set UUID version 4 and variant bits
        bytes[6] = (bytes[6] & 0x0f) | 0x40;
        bytes[8] = (bytes[8] & 0x3f) | 0x80;

        const hex = Array.from(bytes, (byte) =>
          byte.toString(16).padStart(2, "0")
        ).join("");

        keyRef.current = [
          hex.slice(0, 8),
          hex.slice(8, 12),
          hex.slice(12, 16),
          hex.slice(16, 20),
          hex.slice(20, 32),
        ].join("-");
      }

      let coords: { latitude?: number; longitude?: number; accuracy?: number } = {};
      const target =
        eventType === "check_out" && today?.checkoutTarget === "recent" ? today?.recent : today?.current;
      if (target?.location?.geofenceRequired) {
        setMsg({ kind: "info", text: copy.locating });
        const pos = await getPosition();
        if (pos) coords = { latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy };
      }

      await post("/api/attendance/clock", {
        eventType, idempotencyKey: keyRef.current, locale: isArabic ? "ar" : "en", ...coords,
      });
      keyRef.current = null;
      setMsg({ kind: "ok", text: eventType === "check_in" ? copy.okIn : copy.okOut });
      await load();
    } catch (e) {
      const text = e instanceof Error ? e.message : "Error";
      if (!/network|fetch|failed to/i.test(text)) keyRef.current = null;
      setMsg({ kind: "error", text });
    } finally {
      setBusy(false);
    }
  }

  function requestCheckOut() {
    const cur = today?.current;
    // تأكيد الانصراف المبكر يخص الوردية الجارية فقط. بعد نهاية الوردية يُسجَّل الانصراف مباشرة.
    if (today?.checkoutTarget === "current" && cur) {
      const endIso = cur.expectedEnd ?? cur.end;
      const endMs = new Date(endIso).getTime();
      if (Date.now() < endMs) {
        setConfirmOut({
          end: fmtTime(endIso, cur.timezone, isArabic),
          mins: Math.max(1, Math.ceil((endMs - Date.now()) / 60_000)),
        });
        return;
      }
    }
    void clock("check_out");
  }

  /* --------------------------- correction actions --------------------------- */

  function openFix(date?: string) {
    setFx(EMPTY_FIX(date ?? todayKey()));
    setFxError("");
    setFixOpen(true);
  }

  function hasApprovedDeduction(date: string) {
    return proposals.some(
      (p) =>
        p.incident_date === date &&
        p.status === "approved"
    );
  }

  const canFixRecord = (r: any) => FIXABLE_STATUSES.includes(r.status) && !hasApprovedDeduction(r.date);

  const needsIn = fx.type === "missed_check_in" || fx.type === "time_change";
  const needsOut = fx.type === "missed_check_out" || fx.type === "time_change";
  const timeMissing =
    (fx.type === "missed_check_in" && !fx.inTime) ||
    (fx.type === "missed_check_out" && !fx.outTime) ||
    (fx.type === "time_change" && !fx.inTime && !fx.outTime);

  async function submitFix() {
    setFxBusy(true);
    setFxError("");
    try {
      await post("/api/attendance/corrections", {
        workDate: fx.workDate,
        correctionType: fx.type,
        reason: fx.reason,
        ...(needsIn && fx.inTime ? { proposedCheckIn: { date: fx.inDate, time: fx.inTime } } : {}),
        ...(needsOut && fx.outTime ? { proposedCheckOut: { date: fx.outDate, time: fx.outTime } } : {}),
      });
      setFixOpen(false);
      setMsg({ kind: "ok", text: copy.fixSent });
      await load();
    } catch (e) {
      setFxError(e instanceof Error ? e.message : "Error");
    } finally {
      setFxBusy(false);
    }
  }

  async function cancelFix(id: string) {
    try {
      await api(`/api/attendance/corrections/${id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "cancel" }),
      });
      setMsg({ kind: "ok", text: copy.cancelled });
      await load();
    } catch (e) {
      setMsg({ kind: "error", text: e instanceof Error ? e.message : "Error" });
    }
  }

  /* -------------------------------- derived -------------------------------- */

  const cur = today?.current;
  const view = cur ?? today?.recent;
  const blockedReason = (today?.blockedReason ?? null) as string | null;

  const monthProposals = useMemo(
    () => proposals.filter((p) => String(p.incident_date).startsWith(month)),
    [proposals, month],
  );

  const stats = useMemo(() => {
    const lateRows = records.filter((r) => r.lateMinutes > 0 && !r.lateIsRunning);
    return [
      { code: "IN", label: copy.statAttended, value: records.filter((r) => r.checkIn).length, note: copy.statAttendedNote },
      { code: "LATE", label: copy.statLate, value: lateRows.length, note: copy.statLateNote },
      { code: "MIN", label: copy.statLateMin, value: lateRows.reduce((n, r) => n + r.lateMinutes, 0), note: copy.statLateMinNote },
      {
        code: "DED", label: copy.statDed,
        value: proposals.filter((p) => OPEN_PROPOSAL.includes(p.status)).length, note: copy.statDedNote,
      },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [records, proposals, isArabic]);

  const recordHeadings = [
    copy.colDate, copy.colShift, copy.colStatus, copy.colIn, copy.colOut,
    copy.colLate, copy.colEarly, copy.colWorked, copy.colDed, copy.colAction,
  ];

  const bannerCls = (kind: "ok" | "error" | "info") =>
    kind === "ok"
      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
      : kind === "info"
        ? "border-blue-200 bg-blue-50 text-blue-800"
        : "border-rose-200 bg-rose-50 text-rose-700";

  const fixBtnCls =
    "inline-flex min-h-10 items-center justify-center gap-x-1.5 whitespace-nowrap rounded-lg border border-[var(--border-default)] bg-[var(--surface)] px-3 py-2 text-xs font-black text-[var(--brand-primary)] transition hover:border-[var(--brand-primary)] hover:bg-[var(--brand-subtle)] active:bg-[var(--brand-subtle)]";

  return (
    <main
      dir={isArabic ? "rtl" : "ltr"}
      className="min-h-[calc(100dvh-64px)] bg-[var(--background)] px-4 py-4 text-[var(--text-primary)] sm:px-6 sm:py-5 lg:px-8"
    >
      <div className="mx-auto max-w-[1540px]">
        {/* ------------------------------ Hero ------------------------------ */}
        <section className="relative overflow-hidden rounded-[24px] border border-[var(--border-default)] bg-[var(--surface)] shadow-[var(--shadow-small)] sm:rounded-[28px]">
          <div className="absolute inset-y-0 start-0 w-1 bg-[var(--brand-primary)]" />
          <div className="grid gap-6 px-5 py-5 sm:px-6 sm:py-7 md:px-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:py-8">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--brand-subtle)] px-3 py-1.5 text-[11px] font-black text-[var(--brand-primary)]">
                  <span className="h-2 w-2 rounded-full bg-[var(--brand-primary)]" />
                  {copy.badge}
                </span>
                <span className="hidden rounded-full border border-[var(--border-default)] bg-[var(--surface-muted)] px-3 py-1.5 text-[11px] font-bold text-[var(--text-secondary)] sm:inline-flex">
                  {copy.badgeSub}
                </span>
              </div>
              <h1 className="mt-3 text-2xl font-black tracking-tight sm:mt-4 sm:text-3xl md:text-4xl">{copy.heroTitle}</h1>
              <p className="mt-2 max-w-4xl text-sm leading-7 text-[var(--text-secondary)] sm:mt-3 md:text-base md:leading-8">
                {copy.heroText}
              </p>
              <div className="mt-5 hidden flex-wrap gap-2 sm:flex">
                {copy.chips.map((chip) => (
                  <span key={chip} className="rounded-lg bg-[var(--surface-muted)] px-3 py-2 text-xs font-bold text-[var(--text-secondary)]">
                    {chip}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        {msg && (
          <div role={msg.kind === "error" ? "alert" : "status"} className={`mt-4 rounded-xl border px-4 py-3 text-sm font-bold ${bannerCls(msg.kind)}`}>
            {msg.text}
          </div>
        )}

        {state === "loading" && (
          <section className="mt-4 rounded-[24px] border border-[var(--border-default)] bg-[var(--surface)] p-8 text-center shadow-[var(--shadow-small)] sm:mt-5 sm:rounded-[28px] sm:p-10">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--brand-subtle)]">
              <span className="h-5 w-5 animate-pulse rounded-full bg-[var(--brand-primary)]" />
            </div>
            <p className="mt-4 text-base font-black">{copy.loadingTitle}</p>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">{copy.loadingText}</p>
          </section>
        )}

        {state === "error" && (
          <section className="mt-4 rounded-[24px] border border-amber-300 bg-amber-50 p-6 text-center text-amber-950 shadow-[var(--shadow-small)] sm:mt-5 sm:rounded-[28px] sm:p-8">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-lg font-black text-amber-800">!</div>
            <h2 className="mt-4 text-xl font-black">{copy.errorTitle}</h2>
            <p className="mx-auto mt-3 max-w-2xl text-sm leading-7">{error}</p>
            <button
              type="button"
              onClick={() => { setState("loading"); void load(); }}
              className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-[var(--text-primary)] px-6 text-sm font-black text-[var(--surface)] transition hover:opacity-90 sm:min-h-11 sm:w-auto"
            >
              {copy.retry}
            </button>
          </section>
        )}

        {state === "loaded" && today && (
          <>
            {/* --------------------------- Today / clock --------------------------- */}
            <section className="mt-4 overflow-hidden rounded-[20px] border border-[var(--border-default)] bg-[var(--surface)] shadow-[var(--shadow-small)] sm:mt-5 sm:rounded-[24px]">
              <div className="flex items-center gap-2 border-b border-[var(--border-default)] bg-[var(--surface-muted)] px-4 py-3.5 sm:px-5 sm:py-4">
                <Clock size={17} className="text-[var(--brand-primary)]" />
                <h2 className="text-sm font-black">{copy.todayTitle}</h2>
              </div>

              <div className="grid gap-4 p-4 sm:gap-6 sm:p-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
                {/* الأزرار أولًا على الجوال: أهم إجراء يومي */}
                <div className="order-first flex flex-col justify-center gap-3 lg:order-last">
                  {cur && blockedReason && (
                    <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-bold text-blue-800">
                      {copy.blocked[blockedReason] ?? blockedReason}
                    </div>
                  )}
                  {today.checkoutTarget === "recent" && (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-900">
                      <p className="font-black">{copy.lateCheckoutTitle}</p>
                      <p className="mt-1 text-xs leading-6">
                        {copy.lateCheckoutText(fmtTime(today.checkoutDeadline, today.recent?.timezone, isArabic))}
                      </p>
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-1">
                    <button
                      type="button"
                      className={primaryBtn}
                      disabled={!today.canCheckIn || busy}
                      onClick={() => void clock("check_in")}
                    >
                      {busy && !confirmOut ? <LoaderCircle size={18} className="animate-spin" /> : <LogIn size={18} />}
                      {copy.checkIn}
                    </button>
                    <button
                      type="button"
                      className={secondaryBtn}
                      disabled={!today.canCheckOut || busy}
                      onClick={requestCheckOut}
                    >
                      <LogOut size={18} /> {copy.checkOut}
                    </button>
                  </div>
                </div>

                <div>
                  {view ? (
                    <div className="grid gap-2.5 sm:grid-cols-2 sm:gap-3">
                      <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-muted)] p-3.5 sm:p-4">
                        <p className="text-xs font-black text-[var(--text-muted)]">{copy.shift}</p>
                        <p className="mt-1.5 break-words font-black sm:mt-2">{view.shiftName}</p>
                        <p dir="ltr" className="mt-1 text-xs font-bold text-[var(--text-secondary)]">
                          {view.flexible
                            ? `${fmtTime(view.start, view.timezone, isArabic)} – ${fmtTime(view.flexLatestStart, view.timezone, isArabic)}`
                            : `${fmtTime(view.start, view.timezone, isArabic)} → ${fmtTime(view.end, view.timezone, isArabic)}`}
                        </p>
                      </div>
                      <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-muted)] p-3.5 sm:p-4">
                        <p className="flex items-center gap-1.5 text-xs font-black text-[var(--text-muted)]">
                          <MapPin size={13} /> {copy.place}
                        </p>
                        <p className="mt-1.5 break-words font-black sm:mt-2">{view.location?.name ?? copy.noPlace}</p>
                        {view.location?.remoteAllowed && (
                          <p className="mt-1 text-xs font-bold text-blue-700">{copy.remote}</p>
                        )}
                      </div>
                      <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-muted)] p-3.5 sm:p-4">
                        <p className="text-xs font-black text-[var(--text-muted)]">{copy.state}</p>
                        <div className="mt-1.5 sm:mt-2"><StatusBadge status={view.live.status} isArabic={isArabic} /></div>
                        {view.live.lateMinutes > 0 && (
                          <p className="mt-2 text-xs font-black text-amber-700">{copy.lateBy}: {view.live.lateMinutes}</p>
                        )}
                      </div>
                      <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-muted)] p-3.5 sm:p-4">
                        <p className="text-xs font-black text-[var(--text-muted)]">{copy.inAt} / {copy.outAt}</p>
                        <p dir="ltr" className="mt-1.5 font-black tabular-nums sm:mt-2">
                          {fmtTime(view.checkIn, view.timezone, isArabic)} — {fmtTime(view.checkOut, view.timezone, isArabic)}
                        </p>
                        {view.live.workedMinutes !== null && (
                          <p className="mt-1 text-xs font-bold text-[var(--text-secondary)]">
                            {copy.worked}: {fmtMinutes(view.live.workedMinutes, isArabic)}
                          </p>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-muted)] p-5 text-sm font-bold text-[var(--text-secondary)]">
                      {copy.blocked[blockedReason ?? "no_active_shift"] ?? copy.blocked.no_active_shift}
                    </div>
                  )}

                  {!cur && view && (
                    <p className="mt-3 text-[11px] font-bold text-[var(--text-muted)]">
                      {copy.recentShift}: {fmtDay(view.workDate, isArabic)}
                    </p>
                  )}
                  {today.next && !cur && (
                    <p className="mt-1 text-[11px] font-bold text-[var(--text-muted)]">
                      {copy.nextShift}: {fmtDay(today.next.workDate, isArabic)} · {today.next.shiftName} · {fmtTime(today.next.start, today.next.timezone, isArabic)}
                    </p>
                  )}
                </div>
              </div>
            </section>

            {/* ------------------------------ Stats ------------------------------ */}
            <section className="mt-4 grid grid-cols-2 gap-2.5 sm:mt-5 sm:gap-3 xl:grid-cols-4">
              {stats.map((card) => (
                <article
                  key={card.code}
                  className="group relative overflow-hidden rounded-2xl border border-[var(--border-default)] bg-[var(--surface)] p-4 shadow-[var(--shadow-small)] transition duration-200 sm:p-5 md:hover:-translate-y-0.5 md:hover:border-[var(--brand-primary)] md:hover:shadow-[var(--shadow-medium)]"
                >
                  <div className="absolute inset-x-0 top-0 h-0.5 origin-start scale-x-0 bg-[var(--brand-primary)] transition-transform duration-200 group-hover:scale-x-100" />
                  <div className="flex items-start justify-between gap-2 sm:gap-4">
                    <div className="min-w-0">
                      <p className="text-xs font-black text-[var(--text-muted)]">{card.label}</p>
                      <h2 className="mt-2 text-2xl font-black tracking-tight tabular-nums sm:mt-3 md:text-3xl">{card.value}</h2>
                    </div>
                    <span className="flex h-8 min-w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--border-default)] bg-[var(--surface-muted)] px-1.5 text-[10px] font-black text-[var(--brand-primary)] sm:h-9 sm:min-w-9 sm:px-2">
                      {card.code}
                    </span>
                  </div>
                  <div className="mt-3 hidden border-t border-[var(--border-default)] pt-3 sm:mt-4 sm:block">
                    <p className="text-[11px] font-bold text-[var(--text-secondary)]">{card.note}</p>
                  </div>
                </article>
              ))}
            </section>

            {/* ------------------------------ Records ------------------------------ */}
            <section className="mt-4 overflow-hidden rounded-[20px] border border-[var(--border-default)] bg-[var(--surface)] shadow-[var(--shadow-small)] sm:mt-5 sm:rounded-[24px]">
              <div className="flex flex-col gap-3 border-b border-[var(--border-default)] bg-[var(--surface-muted)] p-4 sm:flex-row sm:items-end sm:justify-between">
                <div className="flex flex-wrap items-end gap-3">
                  <h2 className="w-full text-sm font-black sm:w-auto sm:pb-3">{copy.recordsTitle}</h2>
                  <label className={`${labelCls} w-full sm:w-auto`}>
                    {copy.month}
                    <input
                      type="month"
                      dir="ltr"
                      value={month}
                      max={todayKey().slice(0, 7)}
                      onChange={(e) => e.target.value && setMonth(e.target.value)}
                      className={`${inputCls} sm:w-52`}
                    />
                  </label>
                </div>
                <button
                  type="button"
                  onClick={() => openFix()}
                  className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] px-5 text-sm font-black text-white transition hover:opacity-90 active:opacity-80 sm:h-11 sm:w-auto"
                >
                  <FilePenLine size={16} /> {copy.fix}
                </button>
              </div>

              {/* جوال: كروت */}
              {records.length > 0 && (
                <ul className="divide-y divide-[var(--border-default)] md:hidden">
                  {records.map((r) => (
                    <li key={`m-${r.date}-${r.shiftName}`} className="space-y-3 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-black">{fmtDay(r.date, isArabic)}</p>
                          <p className="mt-0.5 truncate text-xs font-bold text-[var(--text-secondary)]">{r.shiftName}</p>
                        </div>
                        <StatusBadge status={r.status} isArabic={isArabic} />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div className="rounded-xl bg-[var(--surface-muted)] px-3 py-2.5">
                          <p className="text-[11px] font-black text-[var(--text-muted)]">{copy.colIn}</p>
                          <p dir="ltr" className="mt-0.5 text-sm font-black tabular-nums">{fmtTime(r.checkIn, r.timezone, isArabic)}</p>
                        </div>
                        <div className="rounded-xl bg-[var(--surface-muted)] px-3 py-2.5">
                          <p className="text-[11px] font-black text-[var(--text-muted)]">{copy.colOut}</p>
                          <p dir="ltr" className="mt-0.5 text-sm font-black tabular-nums">{fmtTime(r.checkOut, r.timezone, isArabic)}</p>
                        </div>
                      </div>

                      {(r.lateMinutes > 0 || r.earlyLeaveMinutes > 0 || r.workedMinutes !== null) && (
                        <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs font-bold text-[var(--text-secondary)]">
                          {r.lateMinutes > 0 && (
                            <span title={r.lateIsRunning ? copy.runningLate : undefined} className={r.lateIsRunning ? "italic opacity-80" : ""}>
                              {copy.colLate}: <b className="text-amber-700">{r.lateMinutes}{r.lateIsRunning ? "*" : ""}</b>
                            </span>
                          )}
                          {r.earlyLeaveMinutes > 0 && (
                            <span>{copy.colEarly}: <b className="text-amber-700">{r.earlyLeaveMinutes}</b></span>
                          )}
                          {r.workedMinutes !== null && (
                            <span>{copy.colWorked}: <b className="text-[var(--text-primary)]">{fmtMinutes(r.workedMinutes, isArabic)}</b></span>
                          )}
                        </div>
                      )}

                      {r.lateIsRunning && (
                        <p className="text-[11px] font-bold text-[var(--text-muted)]">* {copy.runningLate}</p>
                      )}

                      {r.proposals.length > 0 && (
                        <div className="space-y-1.5 rounded-xl border border-[var(--border-default)] p-3">
                          <p className="text-[11px] font-black text-[var(--text-muted)]">{copy.colDed}</p>
                          {r.proposals.map((p: any) => (
                            <div key={p.id} className="flex flex-wrap items-center justify-between gap-2">
                              <StatusBadge status={p.status} isArabic={isArabic} />
                              <span className="text-xs font-black">
                                {(p.final_amount ?? p.original_amount) === null ? copy.awaiting : fmtMoney(p.final_amount ?? p.original_amount, isArabic)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {canFixRecord(r) && (
                        <button type="button" onClick={() => openFix(r.date)} className={`${fixBtnCls} w-full`}>
                          <FilePenLine size={16} />
                          {copy.fix}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              {/* لوحة/سطح مكتب: جدول */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[960px] text-start text-sm">
                  <thead className="text-[var(--text-secondary)]">
                    <tr>
                      {recordHeadings.map((h, i) => (
                        <th key={i} scope="col" className="whitespace-nowrap px-4 py-3 text-start text-xs font-black">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-default)]">
                    {records.map((r) => (
                      <tr key={`${r.date}-${r.shiftName}`} className="transition hover:bg-[var(--surface-muted)]">
                        <td className="whitespace-nowrap px-4 py-3.5 font-black">{fmtDay(r.date, isArabic)}</td>
                        <td className="px-4 py-3.5 font-bold text-[var(--text-secondary)]">{r.shiftName}</td>
                        <td className="px-4 py-3.5"><StatusBadge status={r.status} isArabic={isArabic} /></td>
                        <td className="whitespace-nowrap px-4 py-3.5">{fmtTime(r.checkIn, r.timezone, isArabic)}</td>
                        <td className="whitespace-nowrap px-4 py-3.5">{fmtTime(r.checkOut, r.timezone, isArabic)}</td>
                        <td className="px-4 py-3.5">
                          {r.lateMinutes > 0 ? (
                            <span
                              title={r.lateIsRunning ? copy.runningLate : undefined}
                              className={`font-black text-amber-700 ${r.lateIsRunning ? "italic opacity-80" : ""}`}
                            >
                              {r.lateMinutes}{r.lateIsRunning ? "*" : ""}
                            </span>
                          ) : "—"}
                        </td>
                        <td className="px-4 py-3.5">
                          {r.earlyLeaveMinutes > 0 ? <span className="font-black text-amber-700">{r.earlyLeaveMinutes}</span> : "—"}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5">{fmtMinutes(r.workedMinutes, isArabic)}</td>
                        <td className="px-4 py-3.5">
                          {r.proposals.length === 0 ? "—" : (
                            <div className="space-y-1">
                              {r.proposals.map((p: any) => (
                                <div key={p.id} className="flex flex-wrap items-center gap-2">
                                  <StatusBadge status={p.status} isArabic={isArabic} />
                                  <span className="text-xs font-black">
                                    {(p.final_amount ?? p.original_amount) === null ? copy.awaiting : fmtMoney(p.final_amount ?? p.original_amount, isArabic)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          {canFixRecord(r) && (
                            <button type="button" onClick={() => openFix(r.date)} className={fixBtnCls}>
                              <FilePenLine size={16} />
                              {copy.fix}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {records.length === 0 && (
                <div className="px-4 py-12 text-center text-sm font-bold text-[var(--text-secondary)] sm:py-14">
                  {range.future ? copy.futureMonth : copy.noRecords}
                </div>
              )}
            </section>

            {/* --------------------- Deductions + Corrections --------------------- */}
            <section className="mt-4 grid grid-cols-1 gap-4 sm:mt-5 sm:gap-5 xl:grid-cols-2">
              <div className="overflow-hidden rounded-[20px] border border-[var(--border-default)] bg-[var(--surface)] shadow-[var(--shadow-small)] sm:rounded-[24px]">
                <div className="flex items-center justify-between border-b border-[var(--border-default)] bg-[var(--surface-muted)] px-4 py-3.5 sm:px-5 sm:py-4">
                  <h2 className="text-sm font-black">{copy.dedTitle}</h2>
                  <span className="rounded-full bg-[var(--brand-subtle)] px-2.5 py-1 text-[11px] font-black text-[var(--brand-primary)]">
                    {monthProposals.length}
                  </span>
                </div>
                <ul className="divide-y divide-[var(--border-default)]">
                  {monthProposals.map((p) => {
                    const amount = p.final_amount ?? p.original_amount;
                    return (
                      <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
                        <div className="min-w-0">
                          <p className="font-black">{copy.incident[p.incident_type]}</p>
                          <p className="mt-1 text-[11px] font-bold text-[var(--text-secondary)]">
                            {fmtDay(p.incident_date, isArabic)}
                            {p.minutes ? ` · ${p.minutes} ${copy.minShort}` : ""}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <b className="text-sm">{amount === null ? copy.awaiting : fmtMoney(amount, isArabic)}</b>
                          <StatusBadge status={p.status} isArabic={isArabic} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
                {monthProposals.length === 0 && (
                  <div className="px-4 py-10 text-center text-sm font-bold text-[var(--text-secondary)] sm:py-12">{copy.dedEmpty}</div>
                )}
              </div>

              <div className="overflow-hidden rounded-[20px] border border-[var(--border-default)] bg-[var(--surface)] shadow-[var(--shadow-small)] sm:rounded-[24px]">
                <div className="flex items-center justify-between border-b border-[var(--border-default)] bg-[var(--surface-muted)] px-4 py-3.5 sm:px-5 sm:py-4">
                  <h2 className="text-sm font-black">{copy.fixesTitle}</h2>
                  <span className="rounded-full bg-[var(--brand-subtle)] px-2.5 py-1 text-[11px] font-black text-[var(--brand-primary)]">
                    {fixes.length}
                  </span>
                </div>
                <ul className="divide-y divide-[var(--border-default)]">
                  {fixes.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
                      <div className="min-w-0">
                        <p className="font-black">{copy.types[c.correction_type]}</p>
                        <p className="mt-1 text-[11px] font-bold text-[var(--text-secondary)]">{fmtDay(c.work_date, isArabic)}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <StatusBadge status={c.status} isArabic={isArabic} />
                        {c.status === "pending" && (
                          <button
                            type="button"
                            onClick={() => void cancelFix(c.id)}
                            className="min-h-10 rounded-lg border border-[var(--border-default)] bg-[var(--surface)] px-3 py-2 text-xs font-black text-rose-600 transition hover:border-rose-300 hover:bg-rose-50 active:bg-rose-50"
                          >
                            {copy.cancelReq}
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
                {fixes.length === 0 && (
                  <div className="px-4 py-10 text-center text-sm font-bold text-[var(--text-secondary)] sm:py-12">{copy.fixesEmpty}</div>
                )}
              </div>
            </section>
          </>
        )}
      </div>

      {/* ===================== Early check-out confirmation ===================== */}
      {confirmOut && (
        <div
          className="fixed inset-0 z-[120] flex items-end justify-center bg-black/40 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => !busy && setConfirmOut(null)}
        >
          <div
            dir={isArabic ? "rtl" : "ltr"}
            className="max-h-[90dvh] w-full overflow-y-auto rounded-t-[28px] border border-[var(--border-default)] bg-[var(--surface)] pb-[env(safe-area-inset-bottom)] shadow-[var(--shadow-medium)] sm:max-w-md sm:rounded-[28px] sm:pb-0"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative px-5 pb-2 pt-7 text-center sm:px-6">
              <div className="absolute inset-x-0 top-0 h-1 bg-amber-400" />
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
                <AlertTriangle size={26} />
              </div>
              <h2 className="mt-4 text-xl font-black">{copy.earlyTitle}</h2>
              <p className="mt-3 text-sm leading-7 text-[var(--text-secondary)]">
                {copy.earlyText(confirmOut.end, confirmOut.mins)}
              </p>
              <p className="mt-3 rounded-xl bg-[var(--surface-muted)] px-4 py-3 text-xs font-bold leading-6 text-[var(--text-muted)]">
                {copy.earlyNote}
              </p>
            </div>
            <div className="flex flex-col gap-2 p-5 sm:flex-row-reverse sm:p-6">
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  await clock("check_out");
                  setConfirmOut(null);
                }}
                className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 text-sm font-black text-white transition hover:bg-amber-600 disabled:opacity-50"
              >
                {busy ? <LoaderCircle size={18} className="animate-spin" /> : <LogOut size={18} />}
                {copy.earlyConfirm}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmOut(null)}
                className="inline-flex h-12 flex-1 items-center justify-center rounded-xl border border-[var(--border-default)] bg-[var(--surface)] px-5 text-sm font-black text-[var(--text-secondary)] transition hover:border-[var(--brand-primary)] hover:bg-[var(--brand-subtle)] disabled:opacity-50"
              >
                {copy.earlyCancel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================= Correction request modal ========================= */}
      {fixOpen && (
        <div
          className="fixed inset-0 z-[120] flex items-end justify-center bg-black/40 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => !fxBusy && setFixOpen(false)}
        >
          <div
            dir={isArabic ? "rtl" : "ltr"}
            className="max-h-[92dvh] w-full overflow-y-auto overscroll-contain rounded-t-[28px] border border-[var(--border-default)] bg-[var(--surface)] shadow-[var(--shadow-medium)] sm:max-w-xl sm:rounded-[28px]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-[var(--border-default)] bg-[var(--surface-muted)] px-5 py-4 sm:px-6 sm:py-5">
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-primary)] text-white shadow-sm">
                  <CalendarClock size={20} />
                </span>
                <div>
                  <h2 className="text-lg font-black">{copy.modalTitle}</h2>
                  <p className="mt-1 text-xs font-bold leading-6 text-[var(--text-secondary)]">{copy.modalText}</p>
                </div>
              </div>
              <button
                type="button"
                aria-label={copy.close}
                onClick={() => setFixOpen(false)}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] transition hover:bg-[var(--surface)] active:bg-[var(--surface)]"
              >
                <X size={20} />
              </button>
            </div>

            <div className="space-y-4 p-5 sm:p-6">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className={labelCls}>
                  {copy.fixType}
                  <select className={inputCls} value={fx.type} onChange={(e) => setFx({ ...fx, type: e.target.value })}>
                    {TYPES.map((k) => <option key={k} value={k}>{copy.types[k]}</option>)}
                  </select>
                </label>
                <label className={labelCls}>
                  {copy.fixDate}
                  <input
                    type="date"
                    dir="ltr"
                    className={inputCls}
                    value={fx.workDate}
                    max={todayKey()}
                    min={shiftDate(todayKey(), -31)}
                    onChange={(e) =>
                      e.target.value && setFx({ ...fx, workDate: e.target.value, inDate: e.target.value, outDate: e.target.value })
                    }
                  />
                </label>
              </div>

              <p className="rounded-xl bg-[var(--brand-subtle)] px-4 py-3 text-xs font-bold leading-6 text-[var(--brand-primary)]">
                {copy.typeHint[fx.type]}
              </p>

              {needsIn && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className={labelCls}>
                    {copy.fixInDate}
                    <input type="date" dir="ltr" className={inputCls} value={fx.inDate} onChange={(e) => setFx({ ...fx, inDate: e.target.value })} />
                  </label>
                  <label className={labelCls}>
                    {copy.fixIn}
                    <input type="time" dir="ltr" className={inputCls} value={fx.inTime} onChange={(e) => setFx({ ...fx, inTime: e.target.value })} />
                  </label>
                </div>
              )}

              {needsOut && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className={labelCls}>
                    {copy.fixOutDate}
                    <input type="date" dir="ltr" className={inputCls} value={fx.outDate} onChange={(e) => setFx({ ...fx, outDate: e.target.value })} />
                  </label>
                  <label className={labelCls}>
                    {copy.fixOut}
                    <input type="time" dir="ltr" className={inputCls} value={fx.outTime} onChange={(e) => setFx({ ...fx, outTime: e.target.value })} />
                  </label>
                </div>
              )}

              <label className={labelCls}>
                {copy.reason}
                <textarea
                  rows={4}
                  maxLength={1000}
                  placeholder={copy.reasonPh}
                  className="mt-1 block w-full rounded-xl border border-[var(--border-default)] bg-[var(--background)] px-3 py-2.5 text-base font-bold text-[var(--text-primary)] outline-none transition placeholder:text-[var(--text-muted)] focus:border-[var(--brand-primary)] focus:bg-[var(--surface)] sm:text-sm"
                  value={fx.reason}
                  onChange={(e) => setFx({ ...fx, reason: e.target.value })}
                />
              </label>

              {fxError && (
                <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-700">
                  {fxError}
                </div>
              )}

              {/* أزرار ثابتة أسفل النافذة على الجوال */}
              <div className="sticky bottom-0 -mx-5 -mb-5 flex flex-col-reverse gap-2 border-t border-[var(--border-default)] bg-[var(--surface)] px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4 sm:static sm:mx-0 sm:mb-0 sm:flex-row sm:justify-end sm:border-0 sm:p-0 sm:pt-2">
                <button
                  type="button"
                  disabled={fxBusy}
                  onClick={() => setFixOpen(false)}
                  className="inline-flex h-12 items-center justify-center rounded-xl border border-[var(--border-default)] bg-[var(--surface)] px-5 text-sm font-black text-[var(--text-secondary)] transition hover:border-[var(--brand-primary)] hover:bg-[var(--brand-subtle)] disabled:opacity-50 sm:h-11"
                >
                  {copy.close}
                </button>
                <button
                  type="button"
                  disabled={fxBusy || fx.reason.trim().length < 3 || timeMissing}
                  onClick={() => void submitFix()}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] px-6 text-sm font-black text-white transition hover:opacity-90 disabled:opacity-50 sm:h-11"
                >
                  {fxBusy ? <LoaderCircle size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                  {fxBusy ? copy.sending : copy.submit}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}