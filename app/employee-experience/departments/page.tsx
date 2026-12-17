"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Building2, Check, ChevronDown, ChevronUp, CornerDownRight, Landmark,
  Plus, Save, Search, Trash2, UserMinus, UserPlus, UserRound, X,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { getCurrentCompanyId } from "@/lib/companySession";
import { useLocalization } from "@/components/localization/LocalizationContext";
import { api, Banner } from "@/components/attendance/shared";

type Person = { userId: string; name: string };
type Dept = {
  id: string; name: string; parentId: string | null; depth: number; path: string;
  managerUserId: string | null; manager: Person | null; members: Person[];
};
type Candidate = { userId: string; name: string; role: string };
type Employee = { userId: string; name: string; role?: string; departmentId?: string | null };
type Opt = { value: string; label: string; hint?: string };

const card = "overflow-hidden rounded-[24px] border border-[var(--border-default)] bg-[var(--surface)] shadow-[var(--shadow-small)]";
const input = "block h-11 w-full rounded-xl border border-[var(--border-default)] bg-[var(--background)] px-3 text-sm font-bold text-[var(--text-primary)] outline-none transition placeholder:text-[var(--text-muted)] focus:border-[var(--brand-primary)] focus:bg-[var(--surface)]";
const btn = "inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] px-5 text-sm font-black text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50";
const ghost = "inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface)] px-5 text-sm font-black text-[var(--text-secondary)] transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-50";
const send = (url: string, body: unknown, method = "POST") =>
  api(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/* Org-chart connector lines (pure CSS). The chart always lays out LTR so the
   connectors stay correct in Arabic; text inside the nodes still follows the page direction. */
const ORG_CSS = `
.org-chart { --line: var(--text-muted); --gap: 28px; }
.org-chart ul { display: flex; justify-content: center; margin: 0; padding: var(--gap) 0 0; position: relative; list-style: none; }
.org-chart li { position: relative; display: flex; flex-direction: column; align-items: center; padding: var(--gap) 10px 0; list-style: none; }
.org-chart li::before, .org-chart li::after { content: ""; position: absolute; top: 0; right: 50%; width: 50%; height: var(--gap); border-top: 2px solid var(--line); }
.org-chart li::after { right: auto; left: 50%; border-left: 2px solid var(--line); }
.org-chart li::before { border-right: 2px solid var(--line); }
.org-chart li:only-child::before, .org-chart li:only-child::after { display: none; }
.org-chart li:only-child { padding-top: 0; }
.org-chart li:first-child::before, .org-chart li:last-child::after { border: 0 none; }
.org-chart li:last-child::before { border-radius: 0 10px 0 0; }
.org-chart li:first-child::after { border-radius: 10px 0 0 0; }
.org-chart ul ul::before { content: ""; position: absolute; top: 0; left: 50%; height: var(--gap); border-left: 2px solid var(--line); }
.org-chart > ul { padding-top: 0; }
.org-chart > ul > li { padding-top: 0; }
.org-chart > ul > li::before, .org-chart > ul > li::after { display: none; }
`;

/* Select with a search box (works for names in Arabic and English). */
function SearchSelect({
  value, onChange, options, placeholder, searchPlaceholder, clearLabel, noResults,
}: {
  value: string;
  onChange: (v: string) => void;
  options: Opt[];
  placeholder: string;
  searchPlaceholder: string;
  clearLabel?: string;
  noResults: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const norm = (s: string) => s.toLocaleLowerCase().trim();
  const selected = options.find((o) => o.value === value);
  const filtered = options.filter((o) => norm(`${o.label} ${o.hint ?? ""}`).includes(norm(q)));

  const pick = (v: string) => { onChange(v); setOpen(false); setQ(""); };

  return (
    <div ref={ref} className="relative mt-1">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`${input} flex items-center justify-between gap-2 text-start`}
      >
        <span className={`truncate ${selected ? "" : "text-[var(--text-muted)]"}`}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown size={16} className="shrink-0 text-[var(--text-muted)]" />
      </button>

      {open && (
        <div className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--surface)] shadow-[var(--shadow-medium)]">
          <div className="relative border-b border-[var(--border-default)] p-2">
            <Search size={14} className="pointer-events-none absolute start-5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={searchPlaceholder}
              className="h-9 w-full rounded-lg border border-[var(--border-default)] bg-[var(--background)] ps-8 pe-3 text-sm font-bold outline-none focus:border-[var(--brand-primary)]"
            />
          </div>
          <ul className="max-h-56 overflow-y-auto py-1">
            {clearLabel && (
              <li>
                <button type="button" onClick={() => pick("")}
                  className="flex w-full items-center px-3 py-2 text-start text-sm font-bold text-[var(--text-muted)] hover:bg-[var(--surface-muted)]">
                  {clearLabel}
                </button>
              </li>
            )}
            {filtered.map((o) => (
              <li key={o.value}>
                <button type="button" onClick={() => pick(o.value)}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-start text-sm font-bold hover:bg-[var(--surface-muted)] ${
                    o.value === value ? "text-[var(--brand-primary)]" : "text-[var(--text-primary)]"
                  }`}>
                  <span className="min-w-0 truncate">{o.label}</span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    {o.hint && <span className="text-[11px] font-bold text-[var(--text-muted)]">{o.hint}</span>}
                    {o.value === value && <Check size={14} />}
                  </span>
                </button>
              </li>
            ))}
            {filtered.length === 0 && (
              <li className="px-3 py-4 text-center text-xs font-bold text-[var(--text-muted)]">{noResults}</li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

export default function DepartmentsPage() {
  const { locale } = useLocalization();
  const ar = locale === "ar";
  const t = (a: string, e: string) => (ar ? a : e);

  const [companyName, setCompanyName] = useState("");
  const [depts, setDepts] = useState<Dept[]>([]);
  const [cands, setCands] = useState<Candidate[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  // drafts for the opened department
  const [name, setName] = useState("");
  const [mgr, setMgr] = useState("");
  const [parent, setParent] = useState("");
  const [subName, setSubName] = useState("");
  const [memberToAdd, setMemberToAdd] = useState("");

  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api("/api/departments");
      setDepts((r.data ?? []) as Dept[]);
      setCands(r.candidates ?? []);
      setEmployees((r.employees ?? r.candidates ?? []) as Employee[]);
    } catch (e) { setMsg({ kind: "error", text: e instanceof Error ? e.message : "Error" }); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  // company name for the top box of the chart
  useEffect(() => {
    async function loadCompany() {
      const companyId = getCurrentCompanyId();
      if (!companyId) return;
      const { data } = await supabase.from("companies").select("name").eq("id", companyId).single();
      if (data?.name) setCompanyName(data.name);
    }
    void loadCompany();
  }, []);

  const selected = useMemo(() => depts.find((d) => d.id === selectedId) ?? null, [depts, selectedId]);

  // reset drafts only when ANOTHER department is opened (not after every reload)
  useEffect(() => {
    if (!selected) return;
    setName(selected.name);
    setMgr(selected.managerUserId ?? "");
    setParent(selected.parentId ?? "");
    setSubName("");
    setMemberToAdd("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  useEffect(() => {
    if (selectedId && depts.length > 0 && !depts.some((d) => d.id === selectedId)) setSelectedId(null);
  }, [depts, selectedId]);

  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true); setMsg(null);
    try { await fn(); setMsg({ kind: "ok", text: ok }); await load(); }
    catch (e) { setMsg({ kind: "error", text: e instanceof Error ? e.message : "Error" }); }
    finally { setBusy(false); }
  }

  const children = useMemo(() => {
    const m = new Map<string | null, Dept[]>();
    for (const d of depts) {
      const list = m.get(d.parentId) ?? [];
      list.push(d);
      m.set(d.parentId, list);
    }
    return m;
  }, [depts]);

  const descendantsOf = (id: string) => {
    const out = new Set<string>();
    const walk = (x: string) => { for (const c of children.get(x) ?? []) { out.add(c.id); walk(c.id); } };
    walk(id);
    return out;
  };

  const addDept = (parentId: string | null, n: string) =>
    run(async () => {
      await send("/api/departments", { name: n, parentId });
      if (parentId) { setSubName(""); setCollapsed((c) => ({ ...c, [parentId]: false })); } else setNewName("");
    }, t("تمت إضافة الإدارة.", "Department added."));

  const saveDept = (d: Dept) =>
    run(() => send(`/api/departments/${d.id}`, {
      name, parentId: parent || null, managerUserId: mgr || null,
    }, "PATCH"), t("تم الحفظ.", "Saved."));

  const remove = (d: Dept) => {
    if (!window.confirm(t("حذف الإدارة سيزيل ارتباط موظفيها. المتابعة؟", "Deleting removes its members. Continue?"))) return;
    return run(() => api(`/api/departments/${d.id}`, { method: "DELETE" }), t("تم حذف الإدارة.", "Department deleted."));
  };

  const addMember = (d: Dept) =>
    run(async () => {
      await send(`/api/departments/${d.id}/members`, { userId: memberToAdd });
      setMemberToAdd("");
    }, t("تمت إضافة الموظف للإدارة.", "Employee added to the department."));

  const removeMember = (d: Dept, userId: string) =>
    run(() => send(`/api/departments/${d.id}/members`, { userId }, "DELETE"),
      t("تمت إزالة الموظف من الإدارة.", "Employee removed from the department."));

  const searchPh = t("ابحث بالاسم...", "Search by name...");
  const noRes = t("لا توجد نتائج.", "No results.");

  /* ------------------------------ chart node ----------------------------- */
  const renderNode = (d: Dept): ReactNode => {
    const kids = children.get(d.id) ?? [];
    const isCollapsed = collapsed[d.id] === true;
    const isSelected = selectedId === d.id;

    return (
      <li key={d.id}>
        <div className="relative">
          <button
            type="button"
            onClick={() => setSelectedId(isSelected ? null : d.id)}
            dir={ar ? "rtl" : "ltr"}
            className={`flex w-[200px] flex-col items-center gap-1.5 rounded-2xl border-2 px-3 py-3 text-center transition hover:-translate-y-0.5 hover:shadow-[var(--shadow-medium)] ${
              isSelected
                ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white shadow-[var(--shadow-medium)]"
                : "border-[var(--border-default)] bg-[var(--surface)] text-[var(--text-primary)] shadow-[var(--shadow-small)] hover:border-[var(--brand-primary)]"
            }`}
          >
            <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${isSelected ? "bg-white/20 text-white" : "bg-[var(--brand-subtle)] text-[var(--brand-primary)]"}`}>
              <Building2 size={18} />
            </span>
            <span className="w-full truncate text-sm font-black">{d.name}</span>
            <span className={`flex w-full items-center justify-center gap-1 truncate text-[11px] font-bold ${isSelected ? "text-white/80" : d.manager ? "text-[var(--text-muted)]" : "text-amber-600"}`}>
              {d.manager ? <><UserRound size={11} />{d.manager.name}</> : t("بدون مدير", "No manager")}
            </span>
            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-black ${isSelected ? "bg-white/20 text-white" : "bg-[var(--surface-muted)] text-[var(--text-secondary)]"}`}>
              <UserRound size={11} />{d.members.length}
            </span>
          </button>

          {kids.length > 0 && (
            <button
              type="button"
              onClick={() => setCollapsed((c) => ({ ...c, [d.id]: !isCollapsed }))}
              title={isCollapsed ? t("إظهار الفروع", "Show branches") : t("إخفاء الفروع", "Hide branches")}
              className="absolute -bottom-3 left-1/2 z-10 flex h-6 min-w-6 -translate-x-1/2 items-center justify-center gap-0.5 rounded-full border-2 border-[var(--border-default)] bg-[var(--surface)] px-1.5 text-[10px] font-black text-[var(--text-secondary)] hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)]"
            >
              {isCollapsed ? <>{kids.length}<ChevronDown size={11} /></> : <ChevronUp size={11} />}
            </button>
          )}
        </div>

        {kids.length > 0 && !isCollapsed && <ul>{kids.map(renderNode)}</ul>}
      </li>
    );
  };

  /* ---------------------------- details drawer --------------------------- */
  const renderDetails = (d: Dept) => {
    const blocked = descendantsOf(d.id);
    const memberIds = new Set(d.members.map((m) => m.userId));
    const deptNameById = new Map(depts.map((x) => [x.id, x.name]));

    const managerOpts: Opt[] = cands.map((c) => ({ value: c.userId, label: c.name, hint: c.role }));
    const parentOpts: Opt[] = depts.filter((x) => x.id !== d.id && !blocked.has(x.id)).map((x) => ({ value: x.id, label: x.path }));
    const employeeOpts: Opt[] = employees
      .filter((e) => !memberIds.has(e.userId))
      .map((e) => ({
        value: e.userId,
        label: e.name,
        hint: e.departmentId ? deptNameById.get(e.departmentId) : undefined,
      }));

    return (
      <div className="fixed inset-0 z-50 flex justify-end" dir={ar ? "rtl" : "ltr"}>
        <div className="absolute inset-0 bg-black/30" onClick={() => setSelectedId(null)} />
        <aside className="relative flex h-full w-full max-w-[460px] flex-col overflow-y-auto bg-[var(--surface)] shadow-2xl">
          <div className="flex items-center gap-3 border-b border-[var(--border-default)] bg-[var(--surface-muted)] px-5 py-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-primary)] text-white shadow-sm">
              <Building2 size={20} />
            </span>
            <input className={input} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
            <button type="button" onClick={() => setSelectedId(null)} aria-label="close"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--surface)] text-[var(--text-secondary)] hover:bg-[var(--surface-muted)]">
              <X size={16} />
            </button>
          </div>

          <div className="flex-1 space-y-5 p-5">
            <div className="text-xs font-black text-[var(--text-secondary)]">
              {t("مدير الإدارة", "Department manager")}
              <SearchSelect
                value={mgr} onChange={setMgr} options={managerOpts}
                placeholder={t("— بدون مدير —", "— No manager —")}
                clearLabel={t("— بدون مدير —", "— No manager —")}
                searchPlaceholder={searchPh} noResults={noRes}
              />
            </div>

            <div className="text-xs font-black text-[var(--text-secondary)]">
              {t("تتبع لإدارة", "Reports to")}
              <SearchSelect
                value={parent} onChange={setParent} options={parentOpts}
                placeholder={t("— مستوى أعلى (بدون إدارة أعلى) —", "— Top level —")}
                clearLabel={t("— مستوى أعلى (بدون إدارة أعلى) —", "— Top level —")}
                searchPlaceholder={t("ابحث عن إدارة...", "Search departments...")} noResults={noRes}
              />
            </div>

            <div>
              <p className="mb-2 text-xs font-black text-[var(--text-secondary)]">{t("الموظفون", "Members")} ({d.members.length})</p>
              <div className="flex flex-wrap gap-2 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-muted)] p-3">
                {d.members.map((m) => (
                  <span key={m.userId} className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface)] py-1.5 ps-2.5 pe-1.5 text-xs font-bold">
                    <UserRound size={12} className="text-[var(--brand-primary)]" />{m.name}
                    <button type="button" disabled={busy} onClick={() => void removeMember(d, m.userId)}
                      title={t("إزالة من الإدارة", "Remove from department")}
                      className="flex h-5 w-5 items-center justify-center rounded text-[var(--text-muted)] transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50">
                      <UserMinus size={12} />
                    </button>
                  </span>
                ))}
                {d.members.length === 0 && <span className="text-xs font-bold text-[var(--text-muted)]">{t("لا يوجد موظفون بعد.", "No members yet.")}</span>}
              </div>

              <div className="mt-3 flex flex-wrap items-end gap-3 rounded-2xl border border-dashed border-[var(--border-default)] p-3">
                <div className="min-w-[180px] flex-1 text-xs font-black text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1"><UserPlus size={13} />{t("إضافة موظف للإدارة", "Add an employee")}</span>
                  <SearchSelect
                    value={memberToAdd} onChange={setMemberToAdd} options={employeeOpts}
                    placeholder={t("— اختر موظفًا —", "— Select an employee —")}
                    searchPlaceholder={searchPh} noResults={noRes}
                  />
                </div>
                <button type="button" className={btn} disabled={busy || !memberToAdd} onClick={() => void addMember(d)}>
                  <UserPlus size={16} />{t("إضافة", "Add")}
                </button>
              </div>
              <p className="mt-2 text-[11px] font-bold leading-5 text-[var(--text-muted)]">
                {t("الموظف في إدارة واحدة فقط. إذا كان في إدارة أخرى (تظهر بجانب اسمه) سيُنقل إلى هذه الإدارة.",
                   "An employee belongs to one department only. If he is in another one (shown next to his name) he will be moved here.")}
              </p>
            </div>

            <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-dashed border-[var(--border-default)] p-3">
              <label className="min-w-[180px] flex-1 text-xs font-black text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-1"><CornerDownRight size={13} />{t("إضافة إدارة فرعية", "Add a sub-department")}</span>
                <input className={`${input} mt-1`} maxLength={80} value={subName} onChange={(e) => setSubName(e.target.value)} />
              </label>
              <button type="button" className={btn} disabled={busy || !subName.trim()} onClick={() => void addDept(d.id, subName.trim())}>
                <Plus size={16} />{t("إضافة", "Add")}
              </button>
            </div>
          </div>

          <div className="sticky bottom-0 flex gap-2 border-t border-[var(--border-default)] bg-[var(--surface-muted)] px-5 py-4">
            <button type="button" className={btn} disabled={busy || !name.trim()} onClick={() => void saveDept(d)}><Save size={16} />{t("حفظ", "Save")}</button>
            <button type="button" className={ghost} disabled={busy} onClick={() => void remove(d)}><Trash2 size={14} />{t("حذف", "Delete")}</button>
          </div>
        </aside>
      </div>
    );
  };

  /* -------------------------------- page --------------------------------- */
  const roots = children.get(null) ?? [];

  return (
    <main dir={ar ? "rtl" : "ltr"} className="min-h-[calc(100vh-64px)] bg-[var(--background)] px-4 py-5 text-[var(--text-primary)] sm:px-6 lg:px-8">
      <style>{ORG_CSS}</style>

      <div className="mx-auto max-w-[1540px]">
        <section className="relative overflow-hidden rounded-[28px] border border-[var(--border-default)] bg-[var(--surface)] shadow-[var(--shadow-small)]">
          <div className="absolute inset-y-0 start-0 w-1 bg-[var(--brand-primary)]" />
          <div className="px-6 py-7 md:px-8 lg:py-8">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--brand-subtle)] px-3 py-1.5 text-[11px] font-black text-[var(--brand-primary)]">
                <span className="h-2 w-2 rounded-full bg-[var(--brand-primary)]" />DEPARTMENTS
              </span>
              <span className="rounded-full border border-[var(--border-default)] bg-[var(--surface-muted)] px-3 py-1.5 text-[11px] font-bold text-[var(--text-secondary)]">
                {t("الأقسام", "Departments")}
              </span>
            </div>
            <h1 className="mt-4 text-3xl font-black tracking-tight md:text-4xl">{t("الهيكل التنظيمي", "Organizational Structure")}</h1>
            <p className="mt-3 max-w-4xl text-sm leading-7 text-[var(--text-secondary)] md:text-base md:leading-8">
              {t("اضغط على أي إدارة لعرض إعداداتها وموظفيها وإضافة موظفين إليها.",
                "Click a department to see its settings and members, and to add employees to it.")}
            </p>
          </div>
        </section>

        {msg && <div className="mt-4"><Banner kind={msg.kind}>{msg.text}</Banner></div>}

        <section className={`${card} mt-5`}>
          <div className="flex flex-wrap items-center justify-end gap-2 border-b border-[var(--border-default)] bg-[var(--surface-muted)] px-5 py-4">
            <input
              className={`${input} !h-10 w-56`}
              maxLength={80}
              placeholder={t("اسم إدارة جديدة", "New department name")}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && newName.trim() && !busy) void addDept(null, newName.trim()); }}
            />
            <button type="button" className={`${btn} !h-10 !px-4`} disabled={busy || !newName.trim()} onClick={() => void addDept(null, newName.trim())}>
              <Plus size={16} />{t("إضافة", "Add")}
            </button>
          </div>

          <div className="overflow-x-auto px-6 py-8">
            <div dir="ltr" className="org-chart mx-auto w-max min-w-full">
              <ul>
                <li>
                  {/* top box = company name */}
                  <div dir={ar ? "rtl" : "ltr"} className="flex w-[220px] flex-col items-center gap-1.5 rounded-2xl bg-[var(--brand-primary)] px-3 py-3.5 text-center text-white shadow-[var(--shadow-medium)]">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/20"><Landmark size={18} /></span>
                    <span className="w-full truncate text-sm font-black">{companyName || t("المنشأة", "Organization")}</span>
                  </div>
                  {roots.length > 0 && <ul>{roots.map(renderNode)}</ul>}
                </li>
              </ul>

              {depts.length === 0 && (
                <p className="mt-6 text-center text-sm font-bold text-[var(--text-secondary)]">{t("لا توجد إدارات بعد.", "No departments yet.")}</p>
              )}
            </div>
          </div>
        </section>
      </div>

      {selected && renderDetails(selected)}
    </main>
  );
}