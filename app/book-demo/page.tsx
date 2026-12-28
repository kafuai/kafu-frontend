"use client";

import React, { useState } from "react";
import { useLocalization } from "@/components/localization/LocalizationContext";

type T = readonly [string, string]; // [عربي, English]

const BULLETS: T[] = [
  ["جولة حية مخصصة لحالة الاستخدام والتحديات الخاصة بك.", "A live walkthrough tailored to your specific use case."],
  ["نقاش استراتيجي حول كيفية دمج المنصة مع عملياتك الحالية.", "A strategic discussion on integrating the platform into your workflows."],
  ["خارطة طريق واضحة للبدء بتجربة تنفيذية موجهة (Pilot).", "A clear roadmap for starting a controlled executive Pilot."],
];

const FIELDS: { name: string; label: T; type: string; ltr?: boolean }[] = [
  { name: "firstName", label: ["الاسم الأول", "First Name"], type: "text" },
  { name: "lastName", label: ["الاسم الأخير", "Last Name"], type: "text" },
  { name: "workEmail", label: ["البريد الإلكتروني للعمل", "Work Email"], type: "email", ltr: true },
  { name: "phoneNumber", label: ["رقم الهاتف", "Phone Number"], type: "tel", ltr: true },
  { name: "companyName", label: ["اسم الشركة", "Company Name"], type: "text" },
];

const CSS = `
.bd{--c:var(--brand-primary,#2563eb);--deep:color-mix(in srgb,var(--c) 38%,#020617);position:relative;overflow:hidden;color:#fff;background:radial-gradient(60% 50% at 50% 0,color-mix(in srgb,var(--c) 75%,transparent),transparent),var(--deep);padding:4rem 1.25rem 7rem}
body:has(.kp) .bd{margin-top:-76px;padding-top:8rem}
.bd:before{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(360px at var(--mx,50%) var(--my,20%),#ffffff24,transparent)}
.bd .grid-bd{position:relative;max-width:1140px;margin:auto;display:grid;gap:3.5rem;align-items:start}
.bd h1{font-size:clamp(2.6rem,6vw,4.8rem);font-weight:900;line-height:1.25;animation:bd-up .8s both}
.bd .lead{font-size:1.15rem;line-height:2;color:#dbe4f0;margin-top:1.2rem;animation:bd-up .8s .15s both}
.bd h2{font-size:1.25rem;font-weight:900;margin:2.5rem 0 1rem}
.bd ol{display:grid;gap:1rem}
.bd li{display:flex;gap:1rem;align-items:center;padding:1.2rem 1.5rem;border:1px solid #ffffff2e;border-radius:40px 12px;line-height:1.8;background:#ffffff0d;animation:bd-side .7s both;transition:translate .25s,rotate .25s}
.bd li:nth-child(even){border-radius:12px 40px}
.bd li:hover{translate:0 -4px;rotate:-1deg}
.bd li b{font-size:2.4rem;font-weight:900;opacity:.5;line-height:1}
.bd .card{background:var(--surface,#fff);color:var(--text-primary,#0f172a);border-radius:36px 110px;padding:clamp(2.5rem,5vw,3.5rem) clamp(1.25rem,4vw,3rem);box-shadow:0 50px 100px #0007;animation:bd-card .9s .2s cubic-bezier(.2,.9,.2,1.1) both}
.bd .card h3{font-size:1.9rem;font-weight:900}
.bd .sub{color:var(--text-secondary,#475569);font-size:.9rem;line-height:1.9;margin:.4rem 0 1.8rem}
.bd form{display:grid;gap:1.1rem}
.bd label{display:grid;gap:.4rem;font-weight:700;font-size:.9rem;align-content:start}
.bd input,.bd select,.bd textarea{width:100%;padding:.85rem 1rem;border-radius:14px;border:2px solid var(--border-default,#e2e8f0);background:var(--background,#fff);color:inherit;font-weight:400;transition:.2s}
.bd input:focus,.bd select:focus,.bd textarea:focus{outline:none;border-color:var(--c);box-shadow:0 0 0 4px color-mix(in srgb,var(--c) 18%,transparent)}
.bd button{padding:1.1rem;border-radius:16px;background:var(--c);color:#fff;font-weight:900;font-size:1.05rem;transition:transform .2s}
.bd button:hover:not(:disabled){transform:translateY(-3px)}
.bd button:focus-visible{outline:3px solid var(--c);outline-offset:3px}
.bd button:disabled{opacity:.6;cursor:wait}
.bd .msg{padding:1rem;border-radius:14px;text-align:center;font-weight:700;animation:bd-up .4s both}
.bd .success{background:#10b9811f;color:#047857}.bd .error{background:#ef44441f;color:#b91c1c}
@media(min-width:640px){.bd form{grid-template-columns:1fr 1fr}.bd .full{grid-column:1/-1}}
@media(min-width:960px){.bd .grid-bd{grid-template-columns:1fr 1.05fr}}
@keyframes bd-up{from{opacity:0;translate:0 30px}}
@keyframes bd-side{from{opacity:0;translate:60px 0}}
@keyframes bd-card{from{opacity:0;translate:0 90px;rotate:5deg}}
@media(prefers-reduced-motion:reduce){.bd *{animation:none!important;transition:none!important}}
`;

export default function BookDemoForm() {
  const { locale } = useLocalization();
  const isArabic = locale === "ar";
  const t = (v: T) => v[isArabic ? 0 : 1];

  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [message, setMessage] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form));

    setStatus("loading");
    setMessage("");

    try {
      const res = await fetch("/api/send-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });

      if (res.ok) {
        setStatus("success");
        setMessage(t(["تم الإرسال بنجاح! سنتواصل معك قريباً.", "Request sent successfully! We will contact you soon."]));
        form.reset();
        setPhoneNumber("");
      } else {
        setStatus("error");
        setMessage(t(["حدث خطأ أثناء الإرسال.", "An error occurred while sending."]));
      }
    } catch {
      setStatus("error");
      setMessage(t(["فشل الاتصال بالخادم، تأكد من الإنترنت.", "Network error. Please check your connection."]));
    }
  };

  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - box.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - box.top}px`);
  };

  return (
    <div dir={isArabic ? "rtl" : "ltr"} className="bd" onPointerMove={move}>
      <style>{CSS}</style>
      <div className="grid-bd">
        <div>
          <h1>{t(["شاهد KAFU AI أثناء العمل", "See KAFU AI in Action"])}</h1>
          <p className="lead">{t(["اكتشف كيف يمكن لمنصة الذكاء المؤسسي الخاصة بنا تحويل آلية اتخاذ القرار والتنفيذ في مؤسستك.", "Discover how our enterprise intelligence platform can transform your organization's decision-making and execution."])}</p>
          <h2>{t(["ماذا تتوقع من العرض التجريبي؟", "What to expect from the demo?"])}</h2>
          <ol>
            {BULLETS.map((bullet, i) => (
              <li key={bullet[1]} style={{ animationDelay: `${0.3 + i * 0.15}s` }}><b>{i + 1}</b>{t(bullet)}</li>
            ))}
          </ol>
        </div>

        <div className="card">
          <h3>{t(["احجز عرضك التجريبي", "Book Your Demo"])}</h3>
          <p className="sub">{t(["املأ النموذج أدناه، وسيقوم خبراء الأتمتة لدينا بتجهيز بيئة تجريبية مخصصة لك.", "Fill out the form below, and our experts will tailor a custom sandbox for your walkthrough."])}</p>

          <form onSubmit={handleSubmit}>
            {FIELDS.map((f) => (
              <label key={f.name}>
                <span>{t(f.label)} *</span>
                <input
                  name={f.name}
                  type={f.type}
                  required
                  dir={f.ltr ? "ltr" : undefined}
                  {...(f.name === "phoneNumber"
                    ? { value: phoneNumber, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setPhoneNumber(e.target.value.replace(/[^0-9+]/g, "")) }
                    : {})}
                />
              </label>
            ))}
            <label>
              <span>{t(["حجم الشركة", "Company Size"])} *</span>
              <select name="companySize" required>
                <option value="">{t(["اختر الحجم...", "Select..."])}</option>
                {["1-50", "51-200", "201-1000", "1000+"].map((size) => <option key={size} value={size}>{size}</option>)}
              </select>
            </label>
            <label className="full">
              <span>{t(["كيف يمكننا مساعدتك؟", "How can we help?"])}</span>
              <textarea name="useCase" rows={3} placeholder={t(["حدثنا باختصار عن التحديات التي تواجهها...", "Tell us briefly about your challenges..."])} />
            </label>
            <button type="submit" className="full" disabled={status === "loading"}>
              {status === "loading" ? t(["جاري الإرسال...", "Sending..."]) : t(["تأكيد الحجز", "Book Demo"])}
            </button>
            {(status === "success" || status === "error") && (
              <div className={`msg full ${status}`} role="status">{message}</div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}