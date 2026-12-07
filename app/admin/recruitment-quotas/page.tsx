"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import Link from "next/link";

import {
  ArrowLeft,
  ArrowRight,
  Gauge,
  Loader2,
  RotateCcw,
  Save,
  Search,
} from "lucide-react";

import { useLocalization } from "@/components/localization/LocalizationContext";

type QuotaRow = {
  id: string;
  name: string;
  slug: string;
  is_active: boolean;
  monthly_limit: number;
  used: number;
  is_custom: boolean;
};

const MAX_LIMIT = 100000;

const COPY = {
  ar: {
    title: "حصص تحليل السير الذاتية",
    subtitle:
      "حدد لكل مؤسسة عدد السير الذاتية التي يحللها الذكاء الاصطناعي شهريًا. يبدأ العداد من الصفر تلقائيًا في أول كل شهر.",
    search: "ابحث باسم المؤسسة...",
    org: "المؤسسة",
    status: "الحالة",
    usage: "الاستهلاك هذا الشهر",
    limit: "الحد الشهري",
    actions: "الإجراء",
    save: "حفظ",
    reset: "تصفير العداد",
    active: "نشطة",
    suspended: "معلقة",
    custom: "مخصص",
    standard: "افتراضي",
    month: "الشهر الحالي",
    saved: "تم حفظ الحد الشهري.",
    resetDone: "تم تصفير عداد هذا الشهر.",
    resetConfirm: "تصفير عداد هذا الشهر لهذه المؤسسة؟",
    invalid: "أدخل رقمًا صحيحًا من 0 إلى 100000.",
    loadError: "تعذر تحميل الحصص.",
    error: "تعذر تنفيذ العملية.",
    noRows: "لا توجد مؤسسات مطابقة.",
    back: "العودة للوحة الإدارة",
  },
  en: {
    title: "CV Analysis Quotas",
    subtitle:
      "Set how many CVs the AI may analyze per month for each organization. The counter restarts automatically on the 1st of every month.",
    search: "Search organizations...",
    org: "Organization",
    status: "Status",
    usage: "Usage this month",
    limit: "Monthly limit",
    actions: "Action",
    save: "Save",
    reset: "Reset counter",
    active: "Active",
    suspended: "Suspended",
    custom: "Custom",
    standard: "Default",
    month: "Current month",
    saved: "Monthly limit saved.",
    resetDone: "This month's counter was reset.",
    resetConfirm: "Reset this month's counter for this organization?",
    invalid: "Enter a whole number from 0 to 100000.",
    loadError: "Unable to load quotas.",
    error: "The operation failed.",
    noRows: "No matching organizations.",
    back: "Back to admin dashboard",
  },
} as const;

const ghostBtn =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface)] px-4 text-sm font-black text-[var(--text-secondary)] transition hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)] disabled:cursor-not-allowed disabled:opacity-50";
const smallBtn =
  "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface)] px-3 text-xs font-black text-[var(--text-secondary)] transition hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)] disabled:cursor-not-allowed disabled:opacity-50";
const thCls = "whitespace-nowrap px-5 py-3 text-start text-xs font-black";

export default function RecruitmentQuotasPage() {
  const { locale } = useLocalization();
  const ar = locale === "ar";
  const t = ar ? COPY.ar : COPY.en;

  const [rows, setRows] = useState<QuotaRow[]>([]);
  const [period, setPeriod] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [search, setSearch] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/recruitment-quotas", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || t.loadError);
      setRows(payload.data ?? []);
      setPeriod(payload.period ?? null);
      setDrafts({});
    } catch (e) {
      setError(e instanceof Error ? e.message : t.loadError);
    } finally {
      setLoading(false);
    }
  }, [t.loadError]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLocaleLowerCase();
    return rows.filter((r) => r.name.toLocaleLowerCase().includes(q));
  }, [rows, search]);

  const monthLabel = period
    ? new Intl.DateTimeFormat(ar ? "ar-SA-u-ca-gregory-nu-latn" : "en-US", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(`${period}T00:00:00Z`))
    : "";

  async function patch(row: QuotaRow, body: Record<string, unknown>, success: string) {
    setBusyId(row.id);
    setNotice(null);
    try {
      const response = await fetch("/api/admin/recruitment-quotas", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organizationId: row.id, ...body }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || t.error);

      setRows((current) =>
        current.map((r) =>
          r.id === row.id
            ? { ...r, monthly_limit: payload.data.monthly_limit, used: payload.data.used, is_custom: payload.data.is_custom }
            : r,
        ),
      );
      setDrafts((d) => {
        const { [row.id]: _drop, ...rest } = d;
        return rest;
      });
      setNotice({ kind: "ok", text: success });
    } catch (e) {
      setNotice({ kind: "error", text: e instanceof Error ? e.message : t.error });
    } finally {
      setBusyId("");
    }
  }

  function saveLimit(row: QuotaRow) {
    const raw = (drafts[row.id] ?? "").trim();
    const value = Number(raw);
    if (!/^\d+$/.test(raw) || !Number.isInteger(value) || value > MAX_LIMIT) {
      setNotice({ kind: "error", text: t.invalid });
      return;
    }
    void patch(row, { monthlyLimit: value }, t.saved);
  }

  function resetUsage(row: QuotaRow) {
    if (!window.confirm(t.resetConfirm)) return;
    void patch(row, { action: "reset_usage" }, t.resetDone);
  }

  return (
    <main
      dir={ar ? "rtl" : "ltr"}
      className="min-h-[calc(100vh-76px)] bg-[var(--background)] px-4 py-5 text-start text-[var(--text-primary)] sm:px-6 lg:px-8"
    >
      <div className="mx-auto max-w-[1540px]">
        <section className="relative overflow-hidden rounded-[28px] border border-[var(--border-default)] bg-[var(--surface)] shadow-[var(--shadow-small)]">
          <div className="absolute inset-y-0 start-0 w-1 bg-[var(--brand-primary)]" />
          <div className="grid gap-6 px-6 py-7 md:px-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:py-8">
            <div className="min-w-0">
              <span className="inline-flex items-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--brand-subtle)] px-3 py-1.5 text-[11px] font-black text-[var(--brand-primary)]">
                <Gauge size={13} />
                PLATFORM ADMIN
              </span>
              <h1 className="mt-4 text-3xl font-black tracking-tight md:text-4xl">{t.title}</h1>
              <p className="mt-3 max-w-3xl text-sm leading-7 text-[var(--text-secondary)] md:text-base md:leading-8">
                {t.subtitle}
              </p>
              {monthLabel && (
                <p className="mt-4 inline-block rounded-lg bg-[var(--surface-muted)] px-3 py-2 text-xs font-bold text-[var(--text-secondary)]">
                  {t.month}: {monthLabel}
                </p>
              )}
            </div>
            <Link href="/admin" className={ghostBtn}>
              {ar ? <ArrowRight size={16} /> : <ArrowLeft size={16} />}
              {t.back}
            </Link>
          </div>
        </section>

        <section className="mt-5 overflow-hidden rounded-[24px] border border-[var(--border-default)] bg-[var(--surface)] shadow-[var(--shadow-small)]">
          <div className="border-b border-[var(--border-default)] bg-[var(--surface-muted)] p-5">
            <div className="relative">
              <Search
                className={`absolute top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)] ${ar ? "right-3" : "left-3"}`}
              />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.search}
                className={`h-11 w-full rounded-xl border border-[var(--border-default)] bg-[var(--background)] text-sm font-bold outline-none transition placeholder:text-[var(--text-muted)] focus:border-[var(--brand-primary)] ${
                  ar ? "pr-10 pl-3" : "pl-10 pr-3"
                }`}
              />
            </div>
          </div>

          {error && (
            <p role="alert" className="m-5 rounded-xl border border-red-200 bg-[var(--critical-background)] px-4 py-3 text-sm font-bold text-[var(--critical)]">
              {error}
            </p>
          )}
          {notice && (
            <p
              role={notice.kind === "error" ? "alert" : "status"}
              className={`m-5 rounded-xl border px-4 py-3 text-sm font-bold ${
                notice.kind === "ok"
                  ? "border-[var(--border-default)] bg-[var(--success-background)] text-[var(--success)]"
                  : "border-red-200 bg-[var(--critical-background)] text-[var(--critical)]"
              }`}
            >
              {notice.text}
            </p>
          )}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-[var(--muted)]/50 text-[var(--text-muted)]">
                <tr>
                  <th className={thCls}>{t.org}</th>
                  <th className={thCls}>{t.status}</th>
                  <th className={thCls}>{t.usage}</th>
                  <th className={thCls}>{t.limit}</th>
                  <th className={thCls}>{t.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)]">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="py-14 text-center text-[var(--brand-primary)]">
                      <Loader2 className="mx-auto animate-spin" />
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-14 text-center text-sm font-bold text-[var(--text-secondary)]">
                      {t.noRows}
                    </td>
                  </tr>
                ) : (
                  filtered.map((row) => {
                    const draft = drafts[row.id];
                    const dirty = draft !== undefined && draft !== String(row.monthly_limit);
                    const busy = busyId === row.id;
                    const pct =
                      row.monthly_limit === 0
                        ? row.used > 0 ? 100 : 0
                        : Math.min(100, Math.round((row.used / row.monthly_limit) * 100));
                    const barColor =
                      pct >= 100 ? "var(--critical)" : pct >= 80 ? "var(--warning)" : "var(--brand-primary)";

                    return (
                      <tr key={row.id} className="transition hover:bg-[var(--surface-muted)]">
                        <td className="px-5 py-4 font-black">
                          {row.name}
                          <span className="ms-2 rounded-md bg-[var(--surface-muted)] px-2 py-0.5 text-[10px] font-black text-[var(--text-muted)]">
                            {row.is_custom ? t.custom : t.standard}
                          </span>
                        </td>
                        <td className="px-5 py-4 text-xs font-black">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 ${
                              row.is_active
                                ? "bg-[var(--success-background)] text-[var(--success)]"
                                : "bg-[var(--warning-background)] text-[var(--warning)]"
                            }`}
                          >
                            <span className="h-1.5 w-1.5 rounded-full bg-current" />
                            {row.is_active ? t.active : t.suspended}
                          </span>
                        </td>
                        <td className="px-5 py-4">
                          <div className="w-48">
                            <p dir="ltr" className="text-xs font-black">
                              {row.used.toLocaleString()} / {row.monthly_limit.toLocaleString()}
                            </p>
                            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--surface-muted)]">
                              <div className="h-full rounded-full" style={{ width: `${pct}%`, background: barColor }} />
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              min={0}
                              max={MAX_LIMIT}
                              step={1}
                              dir="ltr"
                              value={draft ?? String(row.monthly_limit)}
                              onChange={(e) => setDrafts((d) => ({ ...d, [row.id]: e.target.value }))}
                              className="h-9 w-28 rounded-lg border border-[var(--border-default)] bg-[var(--background)] px-3 text-sm font-bold outline-none focus:border-[var(--brand-primary)]"
                            />
                            <button
                              type="button"
                              disabled={!dirty || busy}
                              onClick={() => saveLimit(row)}
                              className={smallBtn}
                            >
                              {busy ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                              {t.save}
                            </button>
                          </div>
                        </td>
                        <td className="px-5 py-4">
                          <button type="button" disabled={busy || row.used === 0} onClick={() => resetUsage(row)} className={smallBtn}>
                            <RotateCcw size={13} />
                            {t.reset}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </main>
  );
}