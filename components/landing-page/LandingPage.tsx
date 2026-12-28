"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useLocalization } from "@/components/localization/LocalizationContext";

type T = readonly [string, string]; // [عربي, English]

const NAV: T[] = [["شؤون الموظفين", "Employee affairs"], ["الحضور والورديات", "Attendance"], ["الإجازات والطلبات", "Leave & requests"], ["المسيرات", "Payroll"], ["التوظيف", "Hiring"]];

const PANELS: { name: T; head: T; text: T; rows: [T, T][] }[] = [
  { name: NAV[0], head: ["ملف كل موظف، مرتب من أول يوم", "Every employee file, in order from day one"], text: ["البيانات الوظيفية والأقسام ومعلومات العمل في سجل واحد، بدل ملفات متفرقة.", "Job data, departments and work details in one record."],
    rows: [[["المسمى الوظيفي", "Job title"], ["أخصائي مالي", "Finance specialist"]], [["القسم", "Department"], ["المالية", "Finance"]], [["موقع العمل", "Location"], ["المقر الرئيسي", "Head office"]]] },
  { name: NAV[1], head: ["تعرف من حضر ومن تأخر", "Know who is in and who is late"], text: ["مواقع العمل وساعات الدوام والورديات والتصحيحات، ومتابعة التأخير والغياب.", "Locations, hours, shifts and corrections, with lateness and absence."],
    rows: [[["الوردية الصباحية", "Morning shift"], ["حاضر", "Present"]], [["تأخير", "Late"], ["بانتظار المراجعة", "To review"]], [["طلب تصحيح", "Correction"], ["مرفوع للمدير", "With manager"]]] },
  { name: NAV[2], head: ["الطلب يمشي لحاله للشخص الصح", "Requests reach the right person"], text: ["إجازات وخدمات وظيفية بمسارات موافقة حسب الصلاحيات، والموظف يتابع الحالة.", "Leave and services routed by permission, with visible status."],
    rows: [[["إجازة سنوية", "Annual leave"], ["معتمدة", "Approved"]], [["تعريف بالراتب", "Salary letter"], ["قيد التنفيذ", "In progress"]], [["إذن خروج", "Exit permit"], ["عند المدير", "With manager"]]] },
  { name: NAV[3], head: ["مسير الرواتب بخطوات واضحة", "Payroll in clear steps"], text: ["تجهيز المسير ومراجعته واعتماده. التحويل البنكي يتم عبر قنواتكم المالية المعتمدة.", "Prepare, review and approve. Transfers go through your own financial channels."],
    rows: [[["تجهيز المسير", "Prepare"], ["مكتمل", "Done"]], [["المراجعة", "Review"], ["مكتملة", "Done"]], [["الاعتماد", "Approval"], ["بانتظار المسؤول", "Pending"]]] },
  { name: NAV[4], head: ["توظيف يسنده الذكاء الاصطناعي", "Hiring, supported by AI"], text: ["فرز السير وترتيب المرشحين، والقرار النهائي لفريقك.", "CV screening and candidate ranking. Your team decides."],
    rows: [[["استلام السير", "CVs received"], ["تم", "Done"]], [["القائمة المختصرة", "Shortlist"], ["جاهزة", "Ready"]], [["المقابلة", "Interview"], ["بقرار الفريق", "Team decides"]]] },
];

const FLOWS: { name: T; steps: [T, T][] }[] = [
  { name: ["طلب إجازة", "Leave request"], steps: [[["الموظف", "Employee"], ["يقدّم الطلب", "Submits"]], [["مدير القسم", "Manager"], ["يوافق", "Approves"]], [["الموارد البشرية", "HR"], ["تعتمد", "Confirms"]], [["الموظف", "Employee"], ["يشوف الحالة", "Sees status"]]] },
  { name: ["مسير الرواتب", "Payroll run"], steps: [[["الموارد البشرية", "HR"], ["تجهّز", "Prepares"]], [["المالية", "Finance"], ["تراجع", "Reviews"]], [["صاحب الصلاحية", "Approver"], ["يعتمد", "Approves"]], [["المالية", "Finance"], ["تحوّل عبر البنك", "Pays via bank"]]] },
  { name: ["موظف جديد", "New hire"], steps: [[["الإدارة الطالبة", "Department"], ["تحدد الاحتياج", "Defines the need"]], [["التوظيف", "Recruiting"], ["يرشّح", "Shortlists"]], [["مدير القسم", "Manager"], ["يختار", "Selects"]], [["شؤون الموظفين", "Employee affairs"], ["تفتح الملف", "Opens the file"]]] },
];

const START: T[] = [["نفهم طريقة عملكم", "We learn how you work"], ["نهيئ هيكلكم وصلاحياتكم", "We set up your structure and roles"], ["نعد الورديات ومسارات الموافقة", "We configure shifts and approvals"], ["نجرب مع فريقكم ونعالج الملاحظات", "We test with your team and refine"]];

const SHIFT: [T, T][] = [
  [["ملفات موظفين موزعة بين المجلدات", "Employee files spread across folders"], ["سجل واحد لكل موظف", "One record per employee"]],
  [["طلبات تضيع بين الرسائل", "Requests lost in messages"], ["كل طلب له حالة ومسؤول", "Every request has a status and owner"]],
  [["مسير يتجمّع يدويًا آخر الشهر", "Payroll pieced together by hand"], ["تجهيز ومراجعة واعتماد في مسار واحد", "Prepare, review and approve in one flow"]],
  [["الإدارات تسأل: وين وصل الموضوع؟", "Departments asking where things stand"], ["الحالة ظاهرة لأصحاب الصلاحية", "Status visible to those permitted"]],
];

const ROLES: [T, T][] = [
  [["شؤون الموظفين", "Employee affairs"], ["ملفات وطلبات وإجازات ومتابعة يومية من شاشة واحدة.", "Files, requests, leave and daily follow-up on one screen."]],
  [["مديرو الإدارات", "Department managers"], ["طلبات الفريق وحضوره، والموافقة ضمن صلاحياتهم.", "Team requests and attendance, approvals within permission."]],
  [["المالية", "Finance"], ["مراجعة المسير واعتماده ببيانات مرتبطة بالموظفين.", "Review and approve payroll tied to employee data."]],
  [["الموظف", "Employee"], ["يقدّم طلبه ويتابعه بنفسه بدون مراجعات متكررة.", "Submits and tracks requests without chasing anyone."]],
];

const CHAT: [T, T][] = [
  [["كيف أقدّم إجازة؟", "How do I request leave?"], ["من الطلبات اختر إجازة، وحدد النوع والتاريخ ثم أرسلها لمديرك.", "Open Requests, choose Leave, set type and dates, then send it to your manager."]],
  [["وين وصل طلبي؟", "Where is my request?"], ["طلبك الآن عند مدير القسم بانتظار الموافقة.", "Your request is with your manager, awaiting approval."]],
  [["أبغى تعريف بالراتب", "I need a salary letter"], ["أقدر أرفع لك الطلب للموارد البشرية وتتابع حالته من هنا.", "I can send that request to HR, and you can track it here."]],
];

const FAQ: [T, T][] = [
  [["ما هو كفو AI؟", "What is KAFU AI?"], ["منصة متكاملة للموارد البشرية: شؤون الموظفين والحضور والإجازات والطلبات والمسيرات والموافقات والتوظيف.", "A complete HR platform: employee affairs, attendance, leave, requests, payroll, approvals and hiring."]],
  [["هل تختلف الصلاحيات حسب المستخدم؟", "Does access differ by user?"], ["نعم، بحسب دور كل مستخدم ومسؤولياته.", "Yes, by each user's role and responsibilities."]],
  [["هل تشمل التحويلات البنكية؟", "Are bank transfers included?"], ["تشمل تجهيز المسيرات واعتمادها، والتحويل يتم عبر قنواتكم المالية المعتمدة.", "It covers preparing and approving payroll; transfers use your own financial channels."]],
  [["هل الذكاء الاصطناعي يقرر من يتوظف؟", "Does AI decide who is hired?"], ["لا، يساعد في الفرز والترتيب والقرار لفريقكم.", "No. It helps screen and rank; your team decides."]],
];

const CSS = `
.k{--c:var(--brand-primary,#2563eb);--deep:color-mix(in srgb,var(--c) 38%,#020617);--bg:var(--background,#fff);--card:var(--surface,#fff);--tx:var(--text-primary,#0f172a);--mu:var(--text-secondary,#475569);--ln:var(--border-default,#e2e8f0);background:var(--bg);color:var(--tx);overflow:clip}
.k .w{max-width:1140px;margin:auto;padding:0 1.25rem}
.k h2{font-size:clamp(2.1rem,5vw,4rem);font-weight:900;line-height:1.25;text-align:center}
.k .hero{background:radial-gradient(70% 55% at 50% 0,color-mix(in srgb,var(--c) 75%,transparent),transparent),var(--deep);color:#fff;text-align:center;padding:7rem 0 3rem;border-radius:0 0 48px 48px}
.k h1{font-size:clamp(2.8rem,8vw,6.5rem);font-weight:900;line-height:1.2}
.k h1 span{display:block;animation:k-up .9s both}.k h1 span+span{animation-delay:.25s}
.k .btn{display:inline-block;margin-top:2rem;background:#fff;color:var(--deep);font-weight:800;padding:1rem 2.4rem;border-radius:14px;transition:transform .2s}
.k .btn:hover{transform:translateY(-3px) scale(1.03)}.k a:focus-visible,.k button:focus-visible{outline:3px solid var(--c);outline-offset:3px}
.k .stage{perspective:1400px;margin-top:4rem}
.k .dash{display:grid;grid-template-columns:200px 1fr;background:var(--card);color:var(--tx);border-radius:24px;overflow:hidden;text-align:start;box-shadow:0 50px 100px #0008;transform:rotateX(var(--tilt,24deg));transform-origin:50% 0}
.k .side{border-inline-end:1px solid var(--ln);padding:1rem;display:grid;gap:4px;align-content:start}
.k .side button{text-align:start;padding:.7rem .9rem;border-radius:10px;font-weight:700;font-size:.9rem}
.k .side button[aria-pressed=true],.k .tabs button[aria-pressed=true]{background:var(--c);color:#fff}
.k .view{padding:2rem;min-height:340px}
.k .row{display:flex;justify-content:space-between;gap:1rem;padding:1rem 1.2rem;border:1px solid var(--ln);border-radius:14px;margin-top:.7rem;animation:k-up .5s both}
.k .row b{color:var(--c)}
.k .stack{padding-block:4rem}
.k .panel{position:sticky;display:grid;gap:2.5rem;align-items:center;min-height:430px;margin-top:3rem;padding:clamp(2rem,5vw,4rem);border:1px solid var(--ln);background:var(--card);box-shadow:0 -18px 50px #0f172a14}
.k .panel:nth-of-type(even){background:var(--deep);color:#fff;--mu:#cbd5e1;--ln:#ffffff26;--c:color-mix(in srgb,var(--brand-primary,#2563eb) 55%,#fff)}
.k .panel h3{font-size:clamp(1.7rem,3.6vw,2.8rem);font-weight:900;line-height:1.3;margin:.8rem 0}
.k p{color:var(--mu);line-height:2}.k .hero p{color:#dbe4f0;font-size:1.2rem;max-width:640px;margin:1.5rem auto 0}
.k .tabs{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin:2.5rem 0}
.k .tabs button{padding:.8rem 1.5rem;border-radius:99px;border:1px solid var(--ln);font-weight:800}
.k .flow{display:grid;gap:1rem}
.k .node{position:relative;border:2px solid var(--ln);border-radius:20px;padding:2rem 1rem;text-align:center;transition:.4s;overflow:hidden}
.k .node.act{border-color:var(--c);background:color-mix(in srgb,var(--c) 10%,var(--card));transform:translateY(-10px)}
.k .node.act:after{content:"";position:absolute;bottom:0;inset-inline-start:0;height:5px;background:var(--c);animation:k-fill 2.2s linear both}
.k .big{margin-top:8rem;background:var(--deep);color:#fff;border-radius:48px 48px 0 0;padding:7rem 0;text-align:center}
.k .big ol{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:1px;background:#ffffff26;margin:4rem 0 2rem;text-align:start}
.k .big li{background:var(--deep);padding:2rem 1.5rem;font-weight:800;font-size:1.15rem}
.k .big li b{display:block;font-size:3.5rem;opacity:.45}
.k .quad{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:1rem}
.k .box{border:1px solid var(--ln);border-radius:24px;padding:2rem;background:var(--card);font-weight:800;font-size:1.15rem;animation:k-up .6s both}
.k .box h3{font-size:1.35rem;margin-bottom:.6rem}.k .box p{font-weight:400;font-size:1rem}
.k .bad{border-style:dashed;color:var(--mu);rotate:-1.5deg}.k .bad:nth-child(even){rotate:2deg}
.k .good{border-color:var(--c);background:color-mix(in srgb,var(--c) 9%,var(--card))}
.k .vs{display:grid;gap:1.25rem;max-width:960px;margin:3.5rem auto 0}
.k .vs>div{border-radius:24px;padding:2rem;border:1px solid var(--ln);background:var(--card);color:var(--mu)}
.k .vs>div.us{background:var(--deep);border-color:var(--deep);color:#fff}
.k .vs h3{font-size:1.4rem;font-weight:900;margin-bottom:.5rem}
.k .vs li{display:flex;gap:.8rem;align-items:center;padding:1.1rem 0;line-height:1.8;font-weight:700}
.k .vs li+li{border-top:1px solid var(--ln)}.k .vs .us li+li{border-color:#ffffff1f}
.k .vs i{flex:none;display:grid;place-items:center;width:1.7rem;height:1.7rem;border-radius:50%;font-style:normal;font-size:.8rem;background:color-mix(in srgb,var(--mu) 12%,transparent)}
.k .vs .us i{background:#fff;color:var(--deep)}
@media(min-width:760px){.k .vs{grid-template-columns:1fr 1fr}}
.k .two{display:grid;gap:3rem;align-items:center}
.k .chat{display:grid;gap:1rem;min-height:300px;align-content:center}
.k .me,.k .bot{padding:1rem 1.3rem;border-radius:20px;max-width:85%;animation:k-up .5s both}
.k .me{background:var(--c);color:#fff;justify-self:start}.k .bot{border:1px solid var(--ln);justify-self:end;animation-delay:.6s}
.k details{border-bottom:1px solid var(--ln);padding:1.4rem 0}.k summary{cursor:pointer;font-weight:800;font-size:1.15rem}
@media(min-width:860px){.k .panel{grid-template-columns:1fr 1fr}.k .flow{grid-template-columns:repeat(4,1fr)}.k .two{grid-template-columns:1fr 1fr}}
@media(max-width:859px){.k .dash{grid-template-columns:1fr}.k .side{display:flex;overflow-x:auto;white-space:nowrap}.k .panel{position:relative;top:auto!important}}
@media(max-height:700px){.k .panel{position:relative;top:auto!important}}
@keyframes k-up{from{opacity:0;transform:translateY(30px)}}
@keyframes k-fill{from{width:0}to{width:100%}}
@media(prefers-reduced-motion:reduce){.k *{animation:none!important;transition:none!important}.k .dash{transform:none}}
`;

const FX_CSS = `
.k [data-r]{transition:opacity .9s,translate .9s cubic-bezier(.2,.9,.2,1.2),rotate .9s,scale .9s,filter .9s,transform .4s,background-color .4s,border-color .4s}
.k [data-r]:not([data-in]){opacity:0}
.k [data-r=title]:not([data-in]){filter:blur(18px);scale:1.35}
.k [data-r=panel]:not([data-in]){translate:0 120px;rotate:-5deg;scale:.9}
.k [data-r=scatter]:not([data-in]){translate:-90px 70px;rotate:-18deg}
.k [data-r=scatter]:nth-child(even):not([data-in]){translate:90px -40px;rotate:18deg}
.k [data-r=drop]:not([data-in]){translate:0 -90px;scale:.6}
.k [data-r=side]:not([data-in]){translate:110px 0}
.k [data-r=rise]:not([data-in]){translate:0 40px}
.k .panel{border-radius:36px 130px}.k .panel:nth-of-type(even){border-radius:130px 36px}
.k .quad>article.box:nth-child(odd){border-radius:80px 20px}
.k .quad>article.box:nth-child(even){border-radius:20px 80px;margin-top:2.5rem}
.k .hero{position:relative}
.k .hero:before{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(360px at var(--mx,50%) var(--my,20%),#ffffff2e,transparent)}
.k .hero>.w{position:relative}
.k-tapes{position:relative;height:190px;margin-top:2rem}
.k-tape{position:absolute;top:65px;inset-inline:-5%;overflow:hidden;white-space:nowrap;padding:.8rem 0;font-weight:900;font-size:1.5rem;background:var(--c);color:#fff;rotate:-3deg;direction:ltr}
.k-tape+.k-tape{background:var(--deep);rotate:3deg}
.k-tape div{display:inline-flex;animation:k-run 28s linear infinite}
.k-tape+.k-tape div{animation-direction:reverse}
.k-tape span{padding-inline:1.5rem}
@keyframes k-run{to{transform:translateX(-50%)}}
@media(prefers-reduced-motion:reduce){.k-tape div{animation:none}}
`;

function LandingFx() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>("main.k");
    if (!root) return;

    // روابط الهيدر والفوتر
    const ids = ["why", "platform", "flows", "roles", "assistant", "start", "faq"];
    root.querySelectorAll(":scope > section").forEach((s, i) => { s.id = ids[i]; });
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();

    const move = (e: PointerEvent) => {
      const hero = root.querySelector<HTMLElement>(".hero");
      if (!hero) return;
      const box = hero.getBoundingClientRect();
      hero.style.setProperty("--mx", `${e.clientX - box.left}px`);
      hero.style.setProperty("--my", `${e.clientY - box.top}px`);
    };
    root.addEventListener("pointermove", move);

    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return () => root.removeEventListener("pointermove", move);
    }

    const seen = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const el = entry.target as HTMLElement;
        el.setAttribute("data-in", "");
        seen.unobserve(el);
        setTimeout(() => { el.style.transitionDelay = ""; }, 1600);
      });
    }, { threshold: 0.15 });

    const groups: [string, string][] = [
      ["h2", "title"], [".panel", "panel"], [".quad > div", "scatter"], [".quad > article", "drop"],
      [".node", "side"], [".vs > div", "rise"], [".big li", "drop"], [".chat", "scatter"], ["details", "side"], [".tabs", "drop"],
    ];
    groups.forEach(([selector, kind]) => {
      root.querySelectorAll<HTMLElement>(selector).forEach((el, i) => {
        el.dataset.r = kind;
        el.style.transitionDelay = `${(i % 4) * 0.12}s`;
        seen.observe(el);
      });
    });

    return () => {
      seen.disconnect();
      root.removeEventListener("pointermove", move);
    };
  }, []);

  return <style>{FX_CSS}</style>;
}

export function LandingPage() {
  const { locale } = useLocalization();
  const ar = locale === "ar";
  const t = (v: T) => v[ar ? 0 : 1];
  const stage = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState(0);
  const [flow, setFlow] = useState(0);
  const [step, setStep] = useState(0);
  const [q, setQ] = useState(0);

  useEffect(() => {
    // لوحة التحكم تستقيم مع السكرول
    const tilt = () => {
      const el = stage.current;
      if (!el) return;
      const p = Math.min(Math.max((el.getBoundingClientRect().top - 100) / (innerHeight * 0.7), 0), 1);
      el.style.setProperty("--tilt", `${p * 24}deg`);
    };
    tilt();
    addEventListener("scroll", tilt, { passive: true });
    return () => removeEventListener("scroll", tilt);
  }, []);

  useEffect(() => {
    const id = setTimeout(() => setStep((s) => (s + 1) % 4), 2200);
    return () => clearTimeout(id);
  }, [step, flow]);

  const rows = (i: number) => PANELS[i].rows.map(([k, v], n) => (
    <div key={k[1]} className="row" style={{ animationDelay: `${n * 0.12}s` }}><span>{t(k)}</span><b>{t(v)}</b></div>
  ));

  return (
    <main dir={ar ? "rtl" : "ltr"} className="k">
      <style>{CSS}</style>
      <LandingFx />

      <header className="hero">
        <div className="w">
          <h1><span>{t(["كل ما يخص موظفيك", "Everything about your people"])}</span><span>{t(["في مكان واحد", "in one place"])}</span></h1>
          <p>{t(["كفو AI منصة موارد بشرية متكاملة: شؤون الموظفين والحضور والإجازات والمسيرات والتنسيق بين الإدارات، في مكان واحد.", "KAFU AI is a complete HR platform: employee affairs, attendance, leave, payroll and cross-department coordination in one place."])}</p>
          <Link href="/book-demo" className="btn">{t(["احجز عرضًا توضيحيًا", "Book a demo"])}</Link>
          <div className="stage" ref={stage}>
            <div className="dash">
              <nav className="side">
                {NAV.map((n, i) => <button key={n[1]} aria-pressed={tab === i} onClick={() => setTab(i)}>{t(n)}</button>)}
              </nav>
              <div className="view" key={tab}>
                <strong style={{ fontSize: "1.3rem" }}>{t(NAV[tab])}</strong>
                {rows(tab)}
              </div>
            </div>
          </div>
        </div>
      </header>

      <section className="w" style={{ paddingTop: "5rem" }}>
        <h2>{t(["من الفوضى إلى الترتيب", "From scattered to organized"])}</h2>
        <div className="vs">
          {[0, 1].map((side) => (
            <div key={side} className={side ? "us" : ""}>
              <h3>{side ? t(["مع كفو", "With KAFU AI"]) : t(["بدون كفو", "Without KAFU AI"])}</h3>
              <ul>
                {SHIFT.map((x) => (
                  <li key={x[side][1]}><i aria-hidden="true">{side ? "✓" : "✕"}</i>{t(x[side])}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section className="w stack">
        <h2>{t(["قسم الموارد البشرية كامل، على شاشة واحدة", "Your whole HR department on one screen"])}</h2>
        {PANELS.map((p, i) => (
          <article key={p.name[1]} className="panel" style={{ top: 90 + i * 18 }}>
            <div><strong style={{ color: "var(--c)" }}>{t(p.name)}</strong><h3>{t(p.head)}</h3><p>{t(p.text)}</p></div>
            <div aria-label={t(["مثال توضيحي", "Illustrative example"])}>{rows(i)}</div>
          </article>
        ))}
      </section>

      <section className="w" style={{ paddingTop: "5rem" }}>
        <h2>{t(["الإدارات تشتغل مع بعض، مو كل واحد لحاله", "Departments working together"])}</h2>
        <div className="tabs">
          {FLOWS.map((f, i) => <button key={f.name[1]} aria-pressed={flow === i} onClick={() => { setFlow(i); setStep(0); }}>{t(f.name)}</button>)}
        </div>
        <div className="flow">
          {FLOWS[flow].steps.map(([who, does], i) => (
            <div key={`${flow}-${i}`} className={`node ${step === i ? "act" : ""}`}>
              <strong style={{ fontSize: "1.25rem" }}>{t(who)}</strong><p>{t(does)}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="w" style={{ paddingTop: "8rem" }}>
        <h2>{t(["لكل طرف دوره وشاشته", "A role and a view for everyone"])}</h2>
        <div className="quad" style={{ marginTop: "3rem" }}>
          {ROLES.map(([who, what]) => <article key={who[1]} className="box"><h3>{t(who)}</h3><p>{t(what)}</p></article>)}
        </div>
      </section>

      <section className="w two" style={{ paddingTop: "8rem" }}>
        <div>
          <h2>{t(["مساعد يرد على موظفيك", "An assistant for your employees"])}</h2>
          <p style={{ textAlign: "center", margin: "1.5rem 0" }}>{t(["جرّب اضغط على سؤال.", "Try a question."])}</p>
          <div className="tabs">{CHAT.map(([ask], i) => <button key={ask[1]} aria-pressed={q === i} onClick={() => setQ(i)}>{t(ask)}</button>)}</div>
        </div>
        <div className="box chat" key={q} aria-live="polite">
          <small>{t(["محادثة توضيحية", "Illustrative chat"])}</small>
          <div className="me">{t(CHAT[q][0])}</div>
          <div className="bot">{t(CHAT[q][1])}</div>
        </div>
      </section>

      <section className="big">
        <div className="w">
          <h2>{t(["نجهّزها معكم خطوة بخطوة", "We set it up with you, step by step"])}</h2>
          <ol>{START.map((s, i) => <li key={s[1]}><b>{i + 1}</b>{t(s)}</li>)}</ol>
          <Link href="/book-demo" className="btn">{t(["خلّنا نشوف منشأتك", "Let's look at your organization"])}</Link>
        </div>
      </section>

      <section className="w" style={{ padding: "8rem 1.25rem", maxWidth: 860 }}>
        <h2 style={{ marginBottom: "2rem" }}>{t(["أسئلة تهمك", "Questions you may have"])}</h2>
        {FAQ.map(([ask, ans]) => <details key={ask[1]}><summary>{t(ask)}</summary><p>{t(ans)}</p></details>)}
      </section>

    </main>
  );
}