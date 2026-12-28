"use client";

import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { X } from "lucide-react";
import LanguageSwitcher from "@/components/localization/LanguageSwitcher";
import { useLocalization } from "@/components/localization/LocalizationContext";

interface AuthenticationShellProps {
  readonly eyebrow: string;
  readonly title: string;
  readonly description: string;
  readonly children: ReactNode;
  readonly onBack?: () => void;
}

const CSS = `
.au{--c:var(--brand-primary,#2563eb);--deep:color-mix(in srgb,var(--c) 38%,#020617);--soft:color-mix(in srgb,var(--c) 6%,#fff);display:grid;place-items:center;min-height:100dvh;padding:clamp(.75rem,3vw,2.5rem);background:color-mix(in srgb,var(--c) 10%,#fff);color:#0f172a}
.au .card{display:grid;width:100%;max-width:1120px;background:#fff;border-radius:28px;overflow:hidden;box-shadow:0 40px 60px -30px color-mix(in srgb,var(--deep) 45%,transparent);animation:au-up .7s cubic-bezier(.2,.8,.2,1) both}
.au .info{display:none;background:var(--soft);padding:3rem;flex-direction:column;justify-content:space-between;gap:2rem}
.au .logo{display:inline-block;background:var(--deep);border-radius:16px 32px;padding:.8rem 1.2rem}
.au .art{position:relative;height:270px}
.au .tile{position:absolute;background:#fff;border-radius:18px;padding:1rem 1.2rem;box-shadow:0 18px 40px #0f172a1a;font-weight:800;animation:au-float 6s ease-in-out infinite}
.au .tile small{display:block;font-weight:500;color:#64748b}
.au .t1{inset-inline:0 25%;top:10px;rotate:-4deg}.au .t2{inset-inline:25% 0;top:100px;rotate:3deg;animation-delay:-2s;background:var(--deep);color:#fff}.au .t2 small{color:#cbd5e1}.au .t3{inset-inline:8% 20%;top:190px;rotate:-2deg;animation-delay:-4s}
.au a.go{color:var(--c);font-weight:800;text-decoration:underline;text-underline-offset:6px}
@media(min-width:960px){.au .card{grid-template-columns:.85fr 1fr;min-height:640px}.au .info{display:flex}}
@media(min-width:960px){.au .under{display:none}}
body:has(main.au) .kf,body:has(main.au) .kp{display:none}
@keyframes au-up{from{opacity:0;translate:0 30px}}
@keyframes au-float{50%{translate:0 -10px}}
@media(prefers-reduced-motion:reduce){.au *{animation:none!important}}
`;

const TILES = [
  [["طلب إجازة", "Leave request"], ["بانتظار المدير", "With manager"]],
  [["الحضور", "Attendance"], ["الوردية الصباحية", "Morning shift"]],
  [["مسير الرواتب", "Payroll"], ["جاهز للمراجعة", "Ready to review"]],
];

export default function AuthenticationShell({ title, children, onBack }: AuthenticationShellProps) {
  const { locale } = useLocalization();
  const isArabic = locale === "ar";
  const i = isArabic ? 0 : 1;

  const signup = (
    <p className="flex flex-wrap items-center justify-between gap-3 text-sm">
      <span>{isArabic ? "ما عندكم حساب؟" : "No account yet?"}</span>
      <Link href="/book-demo" className="go">{isArabic ? "احجز عرضًا توضيحيًا" : "Book a demo"}</Link>
    </p>
  );

  return (
    <main dir={isArabic ? "rtl" : "ltr"} className="au">
      <style>{CSS}</style>
      <section className="card">
        <aside className="info">
          <div>
            <h1 className="text-3xl font-black leading-snug">{isArabic ? "كل ما يخص موظفيك في مكان واحد" : "Everything about your people in one place"}</h1>
            <p className="mt-3 text-sm leading-7 text-slate-600">{isArabic ? "الحضور والإجازات والطلبات والمسيرات من حساب واحد." : "Attendance, leave, requests and payroll from one account."}</p>
          </div>
          <div className="art" aria-hidden="true">
            {TILES.map(([name, state], n) => (
              <div key={name[1]} className={`tile t${n + 1}`}>{name[i]}<small>{state[i]}</small></div>
            ))}
          </div>
          {signup}
        </aside>

        <div className="flex flex-col p-6 sm:p-10">
          <div className="flex items-center justify-between">
            <LanguageSwitcher />
            {onBack ? (
              <button type="button" onClick={onBack} aria-label={isArabic ? "إغلاق" : "Close"} className="flex h-11 w-11 items-center justify-center rounded-xl hover:bg-slate-100"><X size={20} /></button>
            ) : (
              <Link href="/" aria-label={isArabic ? "إغلاق" : "Close"} className="flex h-11 w-11 items-center justify-center rounded-xl hover:bg-slate-100"><X size={20} /></Link>
            )}
          </div>

          <div className="my-auto py-6">
            <div className="mb-5 text-center">
              <span className="logo">
                <Image src={isArabic ? "/brand/kafu-logo-ar-v2.png" : "/brand/kafu-logo-en.png"} alt={title} width={1406} height={317} style={{ width: 130, height: "auto" }} unoptimized />
              </span>
            </div>
            {children}
          </div>

          <div className="under">{signup}</div>
        </div>
      </section>
    </main>
  );
}