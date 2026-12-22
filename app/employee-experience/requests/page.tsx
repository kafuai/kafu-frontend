"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Bot,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  Inbox,
  FileText,
  Loader2,
  MessageSquareText,
  Search,
  Sparkles,
  UserRound,
  X,
} from "lucide-react";

import { useLocalization } from "@/components/localization/LocalizationContext";

/* -------------------------------------------------------------------------- */
/*                                   Types                                    */
/* -------------------------------------------------------------------------- */

type RequestStatus = "pending" | "approved" | "rejected" | "cancelled";
type RequestKind = "leave" | "employment_letter" | "attendance_correction" | "permission";

type PermissionInfo = {
  permissionDate: string; startTime: string; endTime: string; scheduledMinutes: number;
  kind: "during_shift" | "late_arrival" | "early_leave";
  deduction: {
    type: "none" | "half_day" | "full_day" | "hours"; hours: number | null;
    leave_days: number; leave_year: number; salary_days: number; salary_amount: number;
  } | null;
};

function formatShortReference(id: string): string {
  const shortId = id.replace(/-/g, "").slice(-6).toUpperCase();
  return `REQ-${shortId}`;
}

type ApprovalStepView = {
  order: number;
  name: string | null;
  approverType: string;
  isRequired: boolean;
  skipped: boolean;
  skipReason: string | null;
  pendingResolution: boolean;
  fallbackUsed: boolean;
  approvers: string[];
  decision: { decision: string; note: string | null; by: string; at: string } | null;
};

type ApprovalInfo = {
  instanceId: string;
  status: string;
  currentStep: number | null;
  totalSteps: number;
  effectStatus: string;
  canDecide: boolean;
  steps: ApprovalStepView[];
};

type EmployeeRequest = {
  id: string;
  employeeId: string;
  employeeName: string;
  requestType: RequestKind;
  title: string;
  description: string;
  status: RequestStatus;
  createdAt: string;
  requestedDates?: string;
  leaveTypeLabel?: string;
  leaveBalance?: LeaveBalanceInfo | null;
  attachment?: { fileName: string; mimeType: string; sizeBytes: number } | null;
  approval: ApprovalInfo | null;
  canDecide: boolean;
  permissionInfo?: PermissionInfo | null;
  Permission?: PermissionInfo | null;
};

type ApiLeaveRequest = {
  id: string;
  employeeId: string;
  employeeName: string;
  requestType: RequestKind;
  status: RequestStatus;
  reason: string;
  startDate: number;
  endDate: number;
  createdAt: number;
  leaveType?: string;
  attachment?: { fileName: string; mimeType: string; sizeBytes: number } | null;
  correctionType?: string;
  workDate?: string;
  leaveBalance?: LeaveBalanceInfo | null;
  approval?: ApprovalInfo | null;
  canDecide?: boolean;
  permission?: PermissionInfo | null;
};

type LeaveBalanceInfo = {
  year: number;
  allowance: number;
  approved: number;
  pending: number;
  used: number;
  remaining: number;
  requested: number;
  remainingAfter: number;
};

/* -------------------------------------------------------------------------- */
/*                                Main Page                                   */
/* -------------------------------------------------------------------------- */

export default function EmployeeExperienceRequestsPage() {
  const { locale } = useLocalization();
  const isArabic = locale === "ar";

  const [rawRequests, setRawRequests] = useState<ApiLeaveRequest[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loadState, setLoadState] = useState<"loading" | "loaded" | "error">("loading");
  const [loadError, setLoadError] = useState<string>("");

  const [selectedRequestId, setSelectedRequestId] = useState<string>("");
  const [actionState, setActionState] = useState<"idle" | "working">("idle");
  const [actionMessage, setActionMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [note, setNote] = useState("");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<RequestStatus | "all">("all");
  const [deductionType, setDeductionType] = useState<"none" | "half_day" | "full_day" | "hours">("none");
  const [deductionHours, setDeductionHours] = useState("1");

  // جوال/تابلت: التفاصيل تفتح بشاشة كاملة (على xl تظهر بجانب القائمة دائمًا)
  const [detailOpen, setDetailOpen] = useState(false);
  // المرفق: حالته وخطؤه داخل شاشة التفاصيل (خطأ الصفحة العام يختبئ خلفها على الجوال)
  const [attachBusy, setAttachBusy] = useState(false);
  const [attachError, setAttachError] = useState("");

  function formatDate(timestamp: number) {
    return new Intl.DateTimeFormat(isArabic ? "ar-SA" : "en-US", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(new Date(timestamp));
  }

  const leaveTypeLabels: Record<string, string> = {
    annual: isArabic ? "إجازة سنوية" : "Annual leave",
    sick: isArabic ? "إجازة مرضية" : "Sick leave",
    emergency: isArabic ? "إجازة طارئة" : "Emergency leave",
    unpaid: isArabic ? "إجازة بدون راتب" : "Unpaid leave",
    maternity: isArabic ? "إجازة أمومة" : "Maternity leave",
    other: isArabic ? "إجازة أخرى" : "Other leave",
  };

  const correctionTypeLabels: Record<string, string> = {
    missed_check_in: isArabic ? "نسيان تسجيل الحضور" : "Missed check-in",
    missed_check_out: isArabic ? "نسيان تسجيل الانصراف" : "Missed check-out",
    time_change: isArabic ? "تعديل وقت" : "Time change",
    dispute_late: isArabic ? "اعتراض على التأخير" : "Lateness dispute",
    dispute_absence: isArabic ? "اعتراض على الغياب" : "Absence dispute",
    excuse: isArabic ? "تسجيل عذر" : "Excuse",
  };

  const approverTypeLabels: Record<string, string> = {
    // direct_manager: isArabic ? "المدير المباشر" : "Direct manager",
    department_manager: isArabic ? "مدير القسم" : "Department manager",
    specific_user: isArabic ? "مستخدم محدد" : "Specific user",
    role: isArabic ? "دور" : "Role",
    previous_approver_manager: isArabic ? "مدير قسم الموافق السابق" : "Department head of previous approver",
  };

  const skipReasonLabels: Record<string, string> = {
    same_approver_as_previous: isArabic ? "تم التخطي: نفس الشخص قرر على خطوة سابقة" : "Skipped: same person already decided an earlier step",
    no_eligible_approver: isArabic ? "تم التخطي: لا يوجد موافق مؤهل" : "Skipped: no eligible approver",
    no_previous_approver: isArabic ? "تم التخطي: لا يوجد موافق سابق" : "Skipped: no previous approver",
  };

  function mapApiRequest(item: ApiLeaveRequest): EmployeeRequest {
    const kind = item.requestType;
    const isLeave = kind === "leave";
    const isCorrection = kind === "attendance_correction";
    const isPermission = kind === "permission";

    return {
      id: item.id,
      employeeId: item.employeeId,
      employeeName: item.employeeName,
      requestType: kind,
      title: isPermission
        ? (isArabic ? "طلب استئذان" : "Permission request")
        : isLeave
          ? (isArabic ? "طلب إجازة" : "Leave request")
          : isCorrection
            ? (isArabic ? "طلب تصحيح حضور" : "Attendance correction request")
            : (isArabic ? "طلب خطاب تعريف" : "Employment letter request"),
      description: item.reason,
      status: item.status,
      createdAt: formatDate(item.createdAt),
      requestedDates:
        isPermission && item.permission
          ? `${
              item.permission.kind === "late_arrival"
                ? (isArabic ? "حضور متأخر" : "Late arrival")
                : item.permission.kind === "early_leave"
                  ? (isArabic ? "انصراف مبكر" : "Early leave")
                  : (isArabic ? "استئذان" : "Permission")
            } · ${item.permission.permissionDate} · ${item.permission.startTime} — ${item.permission.endTime}`
          : isLeave && item.startDate && item.endDate
            ? `${formatDate(item.startDate)} — ${formatDate(item.endDate)}`
            : isCorrection && item.workDate
              ? item.workDate
              : undefined,
      Permission: item.permission ?? null,
      leaveTypeLabel:
        isLeave && item.leaveType
          ? leaveTypeLabels[item.leaveType] ?? item.leaveType
          : isCorrection && item.correctionType
            ? correctionTypeLabels[item.correctionType] ?? item.correctionType
            : undefined,
      leaveBalance:
        isLeave && item.status === "pending" ? item.leaveBalance ?? null : null,
      attachment: isLeave ? item.attachment ?? null : null,
      approval: item.approval ?? null,
      canDecide: item.canDecide === true,
    };
  }

  const requests = useMemo(
    () => rawRequests.map(mapApiRequest),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rawRequests, isArabic],
  );

  async function openLeaveAttachment(requestId: string) {
    if (attachBusy) return;
    setAttachBusy(true);
    setAttachError("");

    // على الجوال (خصوصًا iOS) المتصفح يحجب window.open إذا جاء بعد await.
    // نفتح تبويبًا فارغًا فورًا داخل ضغطة المستخدم، ثم نوجّهه للرابط بعد وصوله.
    const popup = window.open("", "_blank");

    try {
      const response = await fetch(`/api/employee-experience/requests/${requestId}/attachment`, { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok || !payload.data?.url) throw new Error(payload.error || "Unable to open attachment");

      if (popup) {
        popup.opener = null;
        popup.location.href = payload.data.url;
      } else {
        // المتصفح منع التبويب الجديد: نفتح الرابط في نفس التبويب
        window.location.href = payload.data.url;
      }
    } catch (error) {
      popup?.close();
      setAttachError(error instanceof Error ? error.message : (isArabic ? "تعذر فتح المرفق" : "Unable to open attachment"));
    } finally {
      setAttachBusy(false);
    }
  }

  async function loadRequests() {
    setLoadState((current) => (current === "loaded" ? current : "loading"));
    setLoadError("");

    try {
      const response = await fetch("/api/employee-experience", { method: "GET" });
      const payload = await response.json();

      if (!response.ok) {
        throw new Error(
          payload.error ??
            (isArabic ? "تعذر تحميل الطلبات." : "Unable to load requests."),
        );
      }

      const raw = (payload.data ?? []) as ApiLeaveRequest[];
      setRawRequests(raw);
      setCanManage(payload.canManage === true);

      // Prefer the request waiting for this user's decision.
      setSelectedRequestId(
        (current) =>
          current ||
          raw.find((r) => r.canDecide)?.id ||
          raw[0]?.id ||
          "",
      );
      setLoadState("loaded");
    } catch (error) {
      setLoadError(
        error instanceof Error
          ? error.message
          : isArabic
            ? "تعذر تحميل الطلبات."
            : "Unable to load requests.",
      );
      setLoadState("error");
    }
  }

  useEffect(() => {
    loadRequests();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // قفل تمرير الصفحة خلف شاشة التفاصيل (على الشاشات الأصغر من xl فقط)
  useEffect(() => {
    if (!detailOpen) return;
    const mq = window.matchMedia("(max-width: 1279px)");
    const apply = () => {
      document.body.style.overflow = mq.matches ? "hidden" : "";
    };
    apply();
    mq.addEventListener("change", apply);
    return () => {
      mq.removeEventListener("change", apply);
      document.body.style.overflow = "";
    };
  }, [detailOpen]);

  // Escape يغلق شاشة التفاصيل
  useEffect(() => {
    if (!detailOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDetailOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [detailOpen]);

  const copy = {
    pageEyebrow: isArabic ? "تجربة الموظف" : "EMPLOYEE EXPERIENCE",
    pageTitle: isArabic
      ? "مركز عمليات الموارد البشرية"
      : "HR Operations Center",
    pageDescription: isArabic
      ? "راجع الطلبات التي تنتظر قرارك حسب مسار الموافقات المعتمد في شركتك."
      : "Review the requests waiting for your decision, following your company's approval workflow.",
    live: isArabic ? "النظام يعمل" : "System operational",
    manager: isArabic
      ? "مدير تجربة الموظف"
      : "Employee Experience Manager",
    managerDescription: isArabic
      ? "يستقبل طلبات الموظفين وينشئها في النظام، ويوجّهها لكل موافق حسب مسار الموافقات."
      : "Receives employee requests, creates them in the system, and routes them to each approver following the approval workflow.",
    requests: isArabic ? "طلبات الموظفين" : "Employee Requests",
    requestsDescription: isArabic
      ? "الطلبات التي تخصك أو تمر عبر مسار موافقتك."
      : "Requests assigned to you or passing through your approval path.",
    searchPlaceholder: isArabic
      ? "ابحث باسم الموظف أو رقم الطلب..."
      : "Search employee name or request ID...",
    all: isArabic ? "الكل" : "All",
    pending: isArabic ? "بانتظار المراجعة" : "Pending",
    approved: isArabic ? "تمت الموافقة" : "Approved",
    rejected: isArabic ? "مرفوض" : "Rejected",
    noRequests: isArabic ? "لا توجد طلبات مطابقة." : "No matching requests.",
    selectRequest: isArabic
      ? "اختر طلبًا لعرض التفاصيل"
      : "Select a request to view details",
    employee: isArabic ? "الموظف" : "Employee",
    employeeId: isArabic ? "اسم الموظف" : "Employee name",
    request: isArabic ? "الطلب" : "Request",
    requestedPeriod: isArabic ? "الفترة المطلوبة" : "Requested period",
    requestedAction: isArabic ? "الإجراء المطلوب" : "Requested Action",
    requestedActionText: isArabic
      ? "مراجعة طلب الموظف والموافقة عليه أو رفضه."
      : "Review the employee request and approve or reject it.",
    approve: isArabic ? "موافقة" : "Approve",
    reject: isArabic ? "رفض" : "Reject",
    notePlaceholder: isArabic
      ? "ملاحظة القرار (إلزامية عند الرفض)"
      : "Decision note (required when rejecting)",
    notYourTurn: isArabic
      ? "ليس لديك إجراء حاليًا على هذا الطلب."
      : "You have no action to take on this request right now.",
    approvalPath: isArabic ? "مسار الموافقة" : "Approval path",
    step: isArabic ? "الخطوة" : "Step",
    optional: isArabic ? "اختيارية" : "optional",
    skipped: isArabic ? "تم التخطي" : "Skipped",
    fallbackHr: isArabic ? "بديل: الموارد البشرية" : "fallback: HR",
    current: isArabic ? "الحالية" : "Current",
    effectFailed: isArabic
      ? "تم حفظ القرار لكن تعذر تنفيذ أثره على الطلب."
      : "The decision was saved but applying it to the request failed.",
    retry: isArabic ? "إعادة المحاولة" : "Retry",
    saved: isArabic ? "تم حفظ القرار." : "Decision saved.",
    loading: isArabic ? "جارٍ تحميل الطلبات..." : "Loading requests...",
    loadErrorTitle: isArabic
      ? "تعذر تحميل الطلبات"
      : "Couldn't load requests",
    actionFailed: isArabic ? "تعذر تنفيذ الإجراء." : "Action failed.",
    createdAt: isArabic ? "تاريخ الإنشاء" : "Created",
    leaveType: isArabic ? "نوع الإجازة" : "Leave type",
    correctionType: isArabic ? "نوع الطلب" : "Request type",
    balanceAllowance: isArabic ? "المسموح" : "Allowance",
    balanceUsed: isArabic ? "المستخدم" : "Used",
    balancePending: isArabic ? "معلّق (طلبات أخرى)" : "Other pending",
    balanceRequested: isArabic ? "المطلوب الآن" : "Requested now",
    balanceAfter: isArabic ? "المتبقي بعد الموافقة" : "Remaining if approved",
    retryRequests: isArabic ? "إعادة المحاولة" : "Retry",
  };

  const selectedRequest =
    requests.find((request) => request.id === selectedRequestId) ??
    requests[0] ??
    null;

  const filteredRequests = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return requests.filter((request) => {
      const matchesStatus =
        statusFilter === "all" || request.status === statusFilter;

      if (!matchesStatus) return false;
      if (!normalizedSearch) return true;

      return [
        request.id,
        formatShortReference(request.id),
        request.employeeId,
        request.employeeName,
        request.description,
      ].some((value) => value.toLowerCase().includes(normalizedSearch));
    });
  }, [requests, search, statusFilter]);

  const stats = useMemo(() => {
    return {
      pending: requests.filter((r) => r.status === "pending").length,
      approved: requests.filter((r) => r.status === "approved").length,
      rejected: requests.filter((r) => r.status === "rejected").length,
    };
  }, [requests]);

  async function handleCancelApprovedLeave(target: EmployeeRequest) {
    const confirmed = window.confirm(isArabic
      ? "هل تريد إلغاء الإجازة المعتمدة؟ سيتم عكس الأيام من رصيد الموظف."
      : "Cancel this approved leave? Its days will be reversed from the employee's usage counter.");
    if (!confirmed) return;

    setActionState("working");
    setActionMessage(null);
    try {
      const response = await fetch(`/api/employee-experience/requests/${target.id}/cancel`, { method: "POST" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error ?? copy.actionFailed);
      setActionMessage({ kind: "ok", text: copy.saved });
      await loadRequests();
    } catch (error) {
      setActionMessage({ kind: "error", text: error instanceof Error ? error.message : copy.actionFailed });
    } finally {
      setActionState("idle");
    }
  }

  async function handleDecision(
    target: EmployeeRequest,
    decision: "approve" | "reject",
  ) {
    setActionState("working");
    setActionMessage(null);
    const deduction =
      target.requestType === "permission" && decision === "approve"
        ? deductionType === "hours"
          ? { type: "hours", hours: Number(deductionHours) }
          : { type: deductionType }
        : undefined;

    try {
      let response: Response;

      if (target.approval) {
        // Request runs through the company's approval workflow.
        response = await fetch(`/api/approvals/${target.approval.instanceId}/decision`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            decision: decision === "approve" ? "approved" : "rejected",
            note,
            ...(deduction ? { deduction } : {}),
          }),
        });
      } else {
        // No workflow: direct HR approval (same endpoints as before).
        const basePath =
          target.requestType === "employment_letter"
            ? "/api/employee-experience/letters"
            : "/api/employee-experience/requests";

        response = await fetch(`${basePath}/${target.id}/${decision}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason: note, ...(deduction ? { deduction } : {}) }),
        });
      }

      const payload = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(payload.error ?? copy.actionFailed);
      }

      setNote("");
      setActionMessage(
        payload.data?.effectStatus === "failed"
          ? { kind: "error", text: copy.effectFailed }
          : { kind: "ok", text: copy.saved },
      );
      await loadRequests();
    } catch (error) {
      console.error(`Failed to ${decision} request:`, error);
      setActionMessage({
        kind: "error",
        text: error instanceof Error ? error.message : copy.actionFailed,
      });
      await loadRequests(); // state may have changed (someone else decided)
    } finally {
      setActionState("idle");
    }
  }

  async function handleRetryEffects(instanceId: string) {
    setActionState("working");
    setActionMessage(null);
    try {
      const response = await fetch(`/api/approvals/${instanceId}/retry`, { method: "POST" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error ?? copy.actionFailed);
      await loadRequests();
    } catch (error) {
      setActionMessage({
        kind: "error",
        text: error instanceof Error ? error.message : copy.actionFailed,
      });
    } finally {
      setActionState("idle");
    }
  }

  const BackIcon = isArabic ? ArrowRight : ArrowLeft;

  // التفاصيل: شاشة كاملة على الجوال/التابلت، وبطاقة عادية على xl
  const detailShell = `min-w-0 bg-[var(--surface)] ${
    detailOpen ? "fixed inset-0 z-[120] overflow-y-auto overscroll-contain" : "hidden"
  } xl:static xl:z-auto xl:block xl:overflow-hidden xl:rounded-[22px] xl:border xl:border-[var(--border-default)] xl:shadow-[var(--shadow-small)]`;

  return (
    <main
      dir={isArabic ? "rtl" : "ltr"}
      className="min-h-[calc(100dvh-64px)] bg-[var(--background)]"
    >
      <div className="mx-auto w-full max-w-[1600px] px-4 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-8">
        {/* Header */}
        <header className="mb-4 flex flex-col gap-5 sm:mb-6 xl:flex-row xl:items-end xl:justify-between">
          <div className="min-w-0">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--surface)] px-3 py-1.5 text-[11px] font-bold tracking-[0.14em] text-[var(--text-muted)] shadow-[var(--shadow-small)]">
                <Sparkles size={14} className="text-[var(--brand-primary)]" />
                {copy.pageEyebrow}
              </span>

              <span className="inline-flex items-center gap-2 rounded-full bg-[var(--success-background)] px-3 py-1.5 text-xs font-bold text-[var(--success)]">
                <span className="h-2 w-2 rounded-full bg-current" />
                {copy.live}
              </span>
            </div>

            <h1 className="text-2xl font-black tracking-[-0.03em] text-[var(--text-primary)] sm:text-3xl lg:text-[34px]">
              {copy.pageTitle}
            </h1>

            <p className="mt-2 max-w-3xl text-sm leading-7 text-[var(--text-secondary)] sm:text-[15px]">
              {copy.pageDescription}
            </p>
          </div>
        </header>

        {/* AI Manager + KPI */}
        <section className="grid grid-cols-1 gap-3 sm:gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(420px,1fr)]">
          <article className="relative overflow-hidden rounded-[20px] border border-[var(--border-default)] bg-[var(--surface)] p-4 shadow-[var(--shadow-small)] sm:rounded-[22px] sm:p-6">
            <div className="pointer-events-none absolute -end-20 -top-24 h-56 w-56 rounded-full bg-[var(--brand-subtle)] opacity-70 blur-3xl" />

            <div className="relative flex items-center gap-4 sm:gap-5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--brand-primary)] text-white shadow-[0_10px_30px_rgba(37,99,235,0.18)] sm:h-14 sm:w-14">
                <Bot size={25} strokeWidth={1.9} />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-black tracking-tight text-[var(--text-primary)] sm:text-xl">
                    {copy.manager}
                  </h2>

                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--success-background)] px-2.5 py-1 text-[11px] font-bold text-[var(--success)]">
                    <Activity size={12} />
                    {isArabic ? "يعمل بشكل طبيعي" : "Operational"}
                  </span>
                </div>

                {/* الوصف الطويل مخفي على الجوال لتوفير المساحة */}
                <p className="mt-2 hidden max-w-3xl text-sm leading-6 text-[var(--text-secondary)] sm:block">
                  {copy.managerDescription}
                </p>
              </div>
            </div>
          </article>

          <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
            <KpiCard
              icon={<Inbox size={19} />}
              value={stats.pending.toString()}
              label={copy.pending}
              tone="warning"
            />
            <KpiCard
              icon={<CheckCircle2 size={19} />}
              value={stats.approved.toString()}
              label={copy.approved}
              tone="success"
            />
            <KpiCard
              icon={<CircleAlert size={19} />}
              value={stats.rejected.toString()}
              label={copy.rejected}
              tone="critical"
            />
          </div>
        </section>

        {/* Main workspace */}
        <section className="mt-4 grid grid-cols-1 gap-5 sm:mt-5 xl:grid-cols-[minmax(0,0.92fr)_minmax(0,1.38fr)]">
          {/* Requests list */}
          <article className="min-w-0 overflow-hidden rounded-[20px] border border-[var(--border-default)] bg-[var(--surface)] shadow-[var(--shadow-small)] sm:rounded-[22px]">
            <div className="border-b border-[var(--border-default)] p-4 sm:p-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <MessageSquareText
                      size={19}
                      className="text-[var(--brand-primary)]"
                    />
                    <h2 className="text-base font-black text-[var(--text-primary)]">
                      {copy.requests}
                    </h2>
                  </div>
                  <p className="mt-1.5 text-xs leading-5 text-[var(--text-muted)]">
                    {copy.requestsDescription}
                  </p>
                </div>

                <span className="flex h-8 min-w-8 items-center justify-center rounded-lg bg-[var(--surface-muted)] px-2 text-xs font-black text-[var(--text-primary)]">
                  {filteredRequests.length}
                </span>
              </div>

              <div className="mt-4">
                {/* text-base على الجوال (16px) كي لا يكبّر iOS الصفحة عند التركيز */}
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={copy.searchPlaceholder}
                  className="h-12 w-full rounded-xl border border-[var(--border-default)] bg-[var(--background)] px-4 text-base text-[var(--text-primary)] outline-none transition placeholder:text-[var(--text-muted)] focus:border-[var(--brand-primary)] focus:bg-[var(--surface)] sm:h-11 sm:text-sm"
                />

                <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
                  <FilterButton
                    active={statusFilter === "all"}
                    label={copy.all}
                    onClick={() => setStatusFilter("all")}
                  />
                  <FilterButton
                    active={statusFilter === "pending"}
                    label={copy.pending}
                    onClick={() => setStatusFilter("pending")}
                  />
                  <FilterButton
                    active={statusFilter === "approved"}
                    label={copy.approved}
                    onClick={() => setStatusFilter("approved")}
                  />
                  <FilterButton
                    active={statusFilter === "rejected"}
                    label={copy.rejected}
                    onClick={() => setStatusFilter("rejected")}
                  />
                </div>
              </div>
            </div>

            <div className="p-2.5 sm:p-3">
              {loadState === "loading" ? (
                <div className="flex min-h-56 flex-col items-center justify-center gap-3 px-6 py-10 text-center">
                  <Loader2
                    size={22}
                    className="animate-spin text-[var(--brand-primary)]"
                  />
                  <p className="text-sm font-bold text-[var(--text-muted)]">
                    {copy.loading}
                  </p>
                </div>
              ) : loadState === "error" ? (
                <div className="flex min-h-56 flex-col items-center justify-center gap-3 px-6 py-10 text-center">
                  <CircleAlert size={22} className="text-[var(--critical)]" />
                  <p className="text-sm font-bold text-[var(--text-primary)]">
                    {copy.loadErrorTitle}
                  </p>
                  <p className="break-words text-xs text-[var(--text-muted)]">
                    {loadError}
                  </p>
                  <button
                    type="button"
                    onClick={loadRequests}
                    className="mt-1 min-h-11 rounded-lg border border-[var(--border-default)] px-4 text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--surface-muted)]"
                  >
                    {copy.retryRequests}
                  </button>
                </div>
              ) : filteredRequests.length > 0 ? (
                <div className="space-y-2">
                  {filteredRequests.map((request) => (
                    <RequestListItem
                      key={request.id}
                      request={request}
                      selected={selectedRequest?.id === request.id}
                      locale={locale}
                      awaitingLabel={isArabic ? "بانتظار قرارك" : "Awaiting you"}
                      onClick={() => {
                        setSelectedRequestId(request.id);
                        setNote("");
                        setActionMessage(null);
                        setAttachError("");
                        setDeductionType("none");
                        setDetailOpen(true);
                      }}
                    />
                  ))}
                </div>
              ) : (
                <div className="flex min-h-56 flex-col items-center justify-center px-6 py-10 text-center">
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--surface-muted)] text-[var(--text-muted)]">
                    <Search size={20} />
                  </span>
                  <p className="mt-4 text-sm font-bold text-[var(--text-primary)]">
                    {copy.noRequests}
                  </p>
                </div>
              )}
            </div>
          </article>

          {/* Details */}
          {selectedRequest ? (
            <article className={detailShell}>
              {/* شريط الرجوع (جوال/تابلت فقط) */}
              <div className="sticky top-0 z-20 flex items-center gap-2 border-b border-[var(--border-default)] bg-[var(--surface)] px-3 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] xl:hidden">
                <button
                  type="button"
                  onClick={() => setDetailOpen(false)}
                  aria-label={isArabic ? "رجوع" : "Back"}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-default)] bg-[var(--surface)] text-[var(--text-secondary)] transition active:bg-[var(--surface-muted)]"
                >
                  <BackIcon size={20} />
                </button>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-black">{selectedRequest.employeeName}</p>
                  <p className="truncate text-[11px] font-bold text-[var(--text-muted)]">
                    {formatShortReference(selectedRequest.id)} · {selectedRequest.title}
                  </p>
                </div>
              </div>

              <div className="border-b border-[var(--border-default)] px-4 py-4 sm:px-6 sm:py-5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="text-xs font-extrabold text-[var(--brand-primary)]"
                    title={selectedRequest.id}
                  >
                    {formatShortReference(selectedRequest.id)}
                  </span>

                  <StatusBadge
                    status={selectedRequest.status}
                    locale={locale}
                  />
                </div>

                <h2 className="mt-2 text-xl font-black tracking-tight text-[var(--text-primary)]">
                  {selectedRequest.title}
                </h2>

                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  {copy.createdAt}: {selectedRequest.createdAt}
                </p>
              </div>

              <div className="space-y-5 p-4 sm:p-6">
                <section>
                  <SectionHeading
                    icon={<UserRound size={17} />}
                    title={copy.employee}
                  />
                  <div className="mt-3 rounded-2xl border border-[var(--border-default)] bg-[var(--background)] p-4">
                    <p className="text-[11px] font-bold text-[var(--text-muted)]">
                      {copy.employeeId}
                    </p>
                    <p className="mt-0.5 break-words font-extrabold text-[var(--text-primary)]">
                      {selectedRequest.employeeName}
                    </p>
                  </div>
                </section>

                <section>
                  <SectionHeading
                    icon={<CalendarDays size={17} />}
                    title={copy.request}
                  />
                  {selectedRequest.leaveTypeLabel && (
                    <div className="mt-3 rounded-2xl border border-[var(--border-default)] bg-[var(--background)] p-4">
                      <p className="text-[11px] font-bold text-[var(--text-muted)]">
                        {selectedRequest.requestType === "leave"
                          ? copy.leaveType
                          : copy.correctionType}
                      </p>
                      <p className="font-bold">
                        {selectedRequest.leaveTypeLabel}
                      </p>
                    </div>
                  )}

                  <div className="mt-3 rounded-2xl border border-[var(--border-default)] bg-[var(--background)] p-4">
                    <p className="whitespace-pre-wrap break-words text-sm leading-7 text-[var(--text-secondary)]">
                      {selectedRequest.description}
                    </p>

                    {selectedRequest.requestedDates ? (
                      <div className="mt-4 flex items-start gap-3 border-t border-[var(--border-default)] pt-4">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--surface)] text-[var(--brand-primary)]">
                          <CalendarDays size={17} />
                        </span>
                        <div className="min-w-0">
                          <p className="text-[11px] font-bold text-[var(--text-muted)]">
                            {copy.requestedPeriod}
                          </p>
                          <p className="mt-0.5 break-words text-sm font-extrabold text-[var(--text-primary)]">
                            {selectedRequest.requestedDates}
                          </p>
                        </div>
                      </div>
                    ) : null}

                    {selectedRequest.attachment && (
                      <div className="mt-4 border-t border-[var(--border-default)] pt-4">
                        <p className="text-[11px] font-bold text-[var(--text-muted)]">{isArabic ? "المرفق" : "Attachment"}</p>
                        <button
                          type="button"
                          disabled={attachBusy}
                          onClick={() => void openLeaveAttachment(selectedRequest.id)}
                          className="mt-2 inline-flex min-h-11 w-full min-w-0 items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface)] px-3 text-sm font-bold text-[var(--brand-primary)] transition hover:border-[var(--brand-primary)] active:bg-[var(--brand-subtle)] disabled:cursor-wait disabled:opacity-60 sm:w-auto sm:max-w-full"
                        >
                          {attachBusy ? (
                            <Loader2 size={16} className="shrink-0 animate-spin" />
                          ) : (
                            <FileText size={16} className="shrink-0" />
                          )}
                          <span className="min-w-0 truncate" dir="auto">{selectedRequest.attachment.fileName}</span>
                          <span className="shrink-0 text-xs">· {isArabic ? "فتح / تحميل" : "Open / download"}</span>
                        </button>
                        {attachError && (
                          <p role="alert" className="mt-2 rounded-xl border border-red-200 bg-[var(--critical-background)] px-3 py-2 text-xs font-bold text-[var(--critical)]">
                            {attachError}
                          </p>
                        )}
                      </div>
                    )}

                    {selectedRequest.leaveBalance ? (
                      <div className="mt-4 border-t border-[var(--border-default)] pt-4">
                        <p className="text-[11px] font-bold text-[var(--text-muted)]">
                          {isArabic
                            ? `رصيد ${selectedRequest.leaveTypeLabel} للموظف`
                            : `Employee ${selectedRequest.leaveTypeLabel} balance`}
                        </p>

                        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
                          <BalanceStat
                            label={copy.balanceAllowance}
                            value={selectedRequest.leaveBalance.allowance}
                          />
                          <BalanceStat
                            label={copy.balanceUsed}
                            value={selectedRequest.leaveBalance.approved}
                          />
                          <BalanceStat
                            label={copy.balancePending}
                            value={selectedRequest.leaveBalance.pending}
                          />
                          <BalanceStat
                            label={copy.balanceRequested}
                            value={selectedRequest.leaveBalance.requested}
                          />
                          <BalanceStat
                            className="col-span-2 sm:col-span-1"
                            label={copy.balanceAfter}
                            value={selectedRequest.leaveBalance.remainingAfter}
                            critical={selectedRequest.leaveBalance.remainingAfter < 0}
                          />
                        </div>
                      </div>
                    ) : null}
                  </div>
                </section>

                {selectedRequest.Permission?.deduction && (
                  <section className="rounded-2xl border border-[var(--border-default)] bg-[var(--background)] p-4 text-sm">
                    <p className="mb-2 text-xs font-black">{isArabic ? "الخصم المطبّق" : "Applied deduction"}</p>
                    <div className="grid grid-cols-3 gap-2">
                      <BalanceStat label={isArabic ? "من الإجازة (يوم)" : "From leave (days)"} value={selectedRequest.Permission.deduction.leave_days} />
                      <BalanceStat label={isArabic ? "من الراتب (يوم)" : "From salary (days)"} value={selectedRequest.Permission.deduction.salary_days} />
                      <BalanceStat label={isArabic ? "مبلغ الراتب (ر.س)" : "Salary amount (SAR)"} value={selectedRequest.Permission.deduction.salary_amount} />
                    </div>
                  </section>
                )}

                {/* Approval path (only for requests that run through a workflow) */}
                {selectedRequest.approval && (
                  <section>
                    <SectionHeading
                      icon={<Activity size={17} />}
                      title={copy.approvalPath}
                    />
                    <ol className="mt-3 space-y-2">
                      {selectedRequest.approval.steps.map((step) => {
                        const isCurrent =
                          selectedRequest.approval?.status === "pending" &&
                          selectedRequest.approval.currentStep === step.order;

                        return (
                          <li
                            key={step.order}
                            className={`rounded-2xl border p-3 ${
                              isCurrent
                                ? "border-[var(--brand-primary)] bg-[var(--brand-subtle)]"
                                : "border-[var(--border-default)]"
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="min-w-0 break-words text-sm font-black text-[var(--text-primary)]">
                                {copy.step} {step.order} ·{" "}
                                {step.name || approverTypeLabels[step.approverType] || step.approverType}
                                {!step.isRequired && (
                                  <span className="ms-2 text-[11px] font-bold text-[var(--text-muted)]">
                                    ({copy.optional})
                                  </span>
                                )}
                              </p>

                              {step.skipped ? (
                                <span className="text-xs font-bold text-[var(--text-muted)]">
                                  {(step.skipReason && skipReasonLabels[step.skipReason]) || copy.skipped}
                                </span>
                              ) : step.decision ? (
                                <StatusBadge
                                  status={step.decision.decision as RequestStatus}
                                  locale={locale}
                                />
                              ) : isCurrent ? (
                                <span className="text-xs font-bold text-[var(--brand-primary)]">
                                  {copy.current}
                                </span>
                              ) : null}
                            </div>

                            {!step.skipped && (
                              <p className="mt-1 break-words text-xs font-bold text-[var(--text-secondary)]">
                                {step.pendingResolution
                                  ? (isArabic ? "يُحدَّد بعد قرار الخطوة السابقة" : "Resolved after the previous step is decided")
                                  : step.approvers.join("، ")}
                                {step.fallbackUsed ? ` · ${copy.fallbackHr}` : ""}
                              </p>
                            )}

                            {step.decision && (
                              <p className="mt-1 break-words text-xs text-[var(--text-secondary)]">
                                {step.decision.by} · {step.decision.at.slice(0, 16).replace("T", " ")}
                                {step.decision.note ? ` — ${step.decision.note}` : ""}
                              </p>
                            )}
                          </li>
                        );
                      })}
                    </ol>

                    {selectedRequest.approval.effectStatus === "failed" && (
                      <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-[var(--critical-background)] p-3 text-xs font-bold text-[var(--critical)]">
                        {copy.effectFailed}
                        {canManage && (
                          <button
                            type="button"
                            disabled={actionState === "working"}
                            onClick={() =>
                              void handleRetryEffects(selectedRequest.approval!.instanceId)
                            }
                            className="min-h-10 rounded-lg border border-red-200 bg-[var(--surface)] px-3 py-1.5 disabled:opacity-50"
                          >
                            {copy.retry}
                          </button>
                        )}
                      </div>
                    )}
                  </section>
                )}

                {/* قسم القرار: ثابت أسفل الشاشة على الجوال/التابلت، عادي على xl */}
                <section className="sticky bottom-0 z-10 -mx-4 -mb-4 max-h-[65dvh] overflow-y-auto overscroll-contain border-t border-[var(--border-default)] bg-[var(--surface)] px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4 shadow-[0_-8px_24px_rgba(15,23,42,0.06)] sm:-mx-6 sm:-mb-6 sm:px-6 xl:static xl:mx-0 xl:mb-0 xl:max-h-none xl:overflow-visible xl:px-0 xl:pb-0 xl:pt-5 xl:shadow-none">
                  {actionMessage && (
                    <div
                      role={actionMessage.kind === "error" ? "alert" : "status"}
                      className={`mb-3 rounded-xl border px-4 py-3 text-xs font-bold ${
                        actionMessage.kind === "ok"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                          : "border-rose-200 bg-rose-50 text-rose-700"
                      }`}
                    >
                      {actionMessage.text}
                    </div>
                  )}

                  {selectedRequest.canDecide ? (
                    <>
                      <p className="mb-1 text-xs font-black text-[var(--text-primary)]">
                        {copy.requestedAction}
                      </p>
                      <p className="mb-3 hidden text-sm leading-7 text-[var(--text-secondary)] sm:block">
                        {copy.requestedActionText}
                      </p>

                      {selectedRequest.requestType === "permission" && (
                        <div className="mb-3 rounded-2xl border border-[var(--border-default)] bg-[var(--background)] p-3 sm:p-4">
                          <p className="mb-2 text-xs font-black">
                            {isArabic ? "مقدار الخصم (من الإجازة السنوية أولًا ثم الراتب)" : "Deduction (annual leave first, then salary)"}
                          </p>
                          <div className="grid grid-cols-2 gap-2">
                            {([
                              ["none", isArabic ? "بدون خصم" : "No deduction"],
                              ["half_day", isArabic ? "خصم نصف يوم" : "Half day"],
                              ["full_day", isArabic ? "خصم يوم كامل" : "Full day"],
                              ["hours", isArabic ? "عدد ساعات محدد" : "Specific hours"],
                            ] as const).map(([k, label]) => (
                              <label key={k} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold ${
                                deductionType === k ? "border-[var(--brand-primary)] bg-[var(--brand-subtle)]" : "border-[var(--border-default)]"}`}>
                                <input type="radio" name="perm-deduction" className="accent-[var(--brand-primary)]"
                                  checked={deductionType === k} onChange={() => setDeductionType(k)} />
                                {label}
                              </label>
                            ))}
                          </div>
                          {deductionType === "hours" && (
                            <input type="number" min="0.25" max="24" step="0.25" dir="ltr" value={deductionHours}
                              onChange={(e) => setDeductionHours(e.target.value)}
                              className="mt-3 h-12 w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface)] px-3 text-base font-bold outline-none focus:border-[var(--brand-primary)] sm:h-11 sm:w-40 sm:text-sm" />
                          )}
                        </div>
                      )}

                      <textarea
                        value={note}
                        onChange={(event) => setNote(event.target.value)}
                        rows={2}
                        maxLength={1000}
                        placeholder={copy.notePlaceholder}
                        className="mb-3 w-full resize-none rounded-xl border border-[var(--border-default)] bg-[var(--background)] px-3 py-2.5 text-base text-[var(--text-primary)] outline-none transition placeholder:text-[var(--text-muted)] focus:border-[var(--brand-primary)] sm:text-sm"
                      />

                      <div className="flex gap-3">
                        <button
                          type="button"
                          onClick={() => void handleDecision(selectedRequest, "approve")}
                          disabled={actionState === "working" || (selectedRequest.requestType === "permission" && deductionType === "hours" && !(Number(deductionHours) > 0))}
                          className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] px-4 text-sm font-extrabold text-white transition hover:bg-[var(--brand-hover)] active:opacity-80 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-11"
                        >
                          {actionState === "working" ? (
                            <Loader2 size={17} className="animate-spin" />
                          ) : (
                            <Check size={17} strokeWidth={2.4} />
                          )}
                          {copy.approve}
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleDecision(selectedRequest, "reject")}
                          disabled={actionState === "working" || note.trim().length < 3}
                          className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-red-200 bg-[var(--surface)] px-4 text-sm font-extrabold text-[var(--critical)] transition hover:bg-[var(--critical-background)] active:bg-[var(--critical-background)] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-11"
                        >
                          <X size={17} strokeWidth={2.4} />
                          {copy.reject}
                        </button>
                      </div>
                    </>
                  ) : selectedRequest.status === "pending" ? (
                    <p className="text-center text-[11px] leading-5 text-[var(--text-muted)]">
                      {copy.notYourTurn}
                    </p>
                  ) : canManage && selectedRequest.requestType === "leave" && selectedRequest.status === "approved" ? (
                    <button
                      type="button"
                      onClick={() => void handleCancelApprovedLeave(selectedRequest)}
                      disabled={actionState === "working"}
                      className="inline-flex min-h-12 w-full items-center justify-center rounded-xl border border-red-200 bg-[var(--surface)] px-4 text-sm font-extrabold text-[var(--critical)] transition hover:bg-[var(--critical-background)] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-10 sm:w-auto"
                    >
                      {isArabic ? "إلغاء الإجازة المعتمدة" : "Cancel approved leave"}
                    </button>
                  ) : null}
                </section>
              </div>
            </article>
          ) : (
            <article className="hidden min-h-[500px] items-center justify-center rounded-[22px] border border-[var(--border-default)] bg-[var(--surface)] p-8 text-center shadow-[var(--shadow-small)] xl:flex">
              <div>
                <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--surface-muted)] text-[var(--text-muted)]">
                  <Inbox size={23} />
                </span>
                <p className="mt-4 font-bold text-[var(--text-primary)]">
                  {copy.selectRequest}
                </p>
              </div>
            </article>
          )}
        </section>
      </div>
    </main>
  );
}

/* -------------------------------------------------------------------------- */
/*                               Components                                   */
/* -------------------------------------------------------------------------- */

function KpiCard({
  icon,
  value,
  label,
  tone,
}: {
  icon: React.ReactNode;
  value: string;
  label: string;
  tone: "brand" | "success" | "warning" | "critical";
}) {
  const toneClasses = {
    brand: "bg-[var(--brand-subtle)] text-[var(--brand-primary)]",
    success: "bg-[var(--success-background)] text-[var(--success)]",
    warning: "bg-[var(--warning-background)] text-[var(--warning)]",
    critical: "bg-[var(--critical-background)] text-[var(--critical)]",
  };

  return (
    <article className="flex min-h-[96px] min-w-0 flex-col justify-between rounded-[18px] border border-[var(--border-default)] bg-[var(--surface)] p-3 shadow-[var(--shadow-small)] sm:min-h-[118px] sm:rounded-[20px] sm:p-4">
      <span
        className={`flex h-8 w-8 items-center justify-center rounded-xl sm:h-9 sm:w-9 ${toneClasses[tone]}`}
      >
        {icon}
      </span>
      <div className="mt-2 min-w-0 sm:mt-3">
        <p className="text-2xl font-black tabular-nums tracking-[-0.04em] text-[var(--text-primary)]">
          {value}
        </p>
        <p className="mt-0.5 truncate text-[11px] font-bold text-[var(--text-muted)] sm:text-xs">
          {label}
        </p>
      </div>
    </article>
  );
}

function FilterButton({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`min-h-10 shrink-0 rounded-lg px-3.5 py-2 text-xs font-extrabold transition ${
        active
          ? "border-2 border-[var(--text-primary)] bg-[var(--surface-muted)] text-[var(--text-primary)]"
          : "border-2 border-transparent bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
      }`}
    >
      {label}
    </button>
  );
}

function RequestListItem({
  request,
  selected,
  locale,
  awaitingLabel,
  onClick,
}: {
  request: EmployeeRequest;
  selected: boolean;
  locale: "ar" | "en";
  awaitingLabel: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group block w-full rounded-2xl border p-3.5 text-start transition active:bg-[var(--background)] sm:p-4 ${
        selected
          ? "border-blue-200 bg-[var(--brand-subtle)]"
          : "border-transparent bg-transparent hover:border-[var(--border-default)] hover:bg-[var(--background)]"
      }`}
    >
      <div className="flex min-w-0 items-start gap-3">
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-black ${
            selected
              ? "bg-[var(--brand-primary)] text-white"
              : "bg-[var(--surface-muted)] text-[var(--text-secondary)]"
          }`}
        >
          <CalendarDays size={16} />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-black text-[var(--text-primary)]">
                {request.employeeName}
              </p>
              <p className="mt-0.5 truncate text-[11px] text-[var(--text-muted)]">
                {formatShortReference(request.id)}
              </p>
            </div>

            <ChevronRight
              size={18}
              className={`mt-1 shrink-0 text-[var(--text-muted)] transition ${
                locale === "ar" ? "rotate-180" : ""
              } ${selected ? "text-[var(--brand-primary)]" : "opacity-60"}`}
            />
          </div>

          <p className="mt-2.5 line-clamp-1 text-sm font-bold text-[var(--text-primary)] sm:mt-3">
            {request.title}
          </p>
          {request.leaveTypeLabel && (
            <span className="mt-2 inline-flex items-center rounded-md bg-[var(--brand-subtle)] px-2 py-1 text-[11px] font-extrabold text-[var(--brand-primary)]">
              {request.leaveTypeLabel}
            </span>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <StatusBadge status={request.status} locale={locale} />
            {request.canDecide && (
              <span className="inline-flex items-center rounded-full bg-[var(--brand-subtle)] px-2.5 py-1 text-[11px] font-extrabold text-[var(--brand-primary)]">
                {awaitingLabel}
              </span>
            )}
            {request.attachment && (
              <span className="inline-flex items-center gap-1 rounded-md bg-[var(--surface-muted)] px-2 py-1 text-[11px] font-extrabold text-[var(--text-secondary)]">
                <FileText size={11} />
                {locale === "ar" ? "مرفق" : "Attachment"}
              </span>
            )}
            <span className="text-[11px] text-[var(--text-muted)]">
              {request.createdAt}
            </span>
          </div>
        </div>
      </div>
    </button>
  );
}

function SectionHeading({
  icon,
  title,
}: {
  icon: React.ReactNode;
  title: string;
}) {
  return (
    <div className="flex items-center gap-2 text-[var(--text-primary)]">
      <span className="text-[var(--brand-primary)]">{icon}</span>
      <h3 className="text-sm font-black">{title}</h3>
    </div>
  );
}

function BalanceStat({
  label,
  value,
  critical = false,
  className = "",
}: {
  label: string;
  value: number;
  critical?: boolean;
  className?: string;
}) {
  return (
    <div className={`min-w-0 rounded-xl border border-[var(--border-default)] bg-[var(--surface)] px-2 py-2.5 text-center ${className}`}>
      <p
        className={`text-base font-black tabular-nums ${
          critical ? "text-[var(--critical)]" : "text-[var(--text-primary)]"
        }`}
      >
        {value}
      </p>
      <p className="mt-0.5 break-words text-[11px] font-bold leading-4 text-[var(--text-muted)]">
        {label}
      </p>
    </div>
  );
}

function StatusBadge({
  status,
  locale,
}: {
  status: RequestStatus;
  locale: "ar" | "en";
}) {
  const labels: Record<RequestStatus, string> = {
    pending: locale === "ar" ? "بانتظار المراجعة" : "Pending",
    approved: locale === "ar" ? "تمت الموافقة" : "Approved",
    rejected: locale === "ar" ? "مرفوض" : "Rejected",
    cancelled: locale === "ar" ? "ملغى" : "Cancelled",
  };

  const classes: Record<RequestStatus, string> = {
    pending: "bg-[var(--warning-background)] text-[var(--warning)]",
    approved: "bg-[var(--success-background)] text-[var(--success)]",
    rejected: "bg-[var(--critical-background)] text-[var(--critical)]",
    cancelled: "bg-[var(--surface-muted)] text-[var(--text-muted)]",
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-extrabold ${classes[status]}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {labels[status]}
    </span>
  );
}