"use client";

import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";

interface AuthenticationShellProps {
  readonly eyebrow: string;
  readonly title: string;
  readonly description: string;
  readonly children: ReactNode;
  readonly onBack?: () => void;
}

export default function AuthenticationShell({
  eyebrow,
  title,
  description,
  children,
  onBack,
}: AuthenticationShellProps) {
  // الضغط على الخلفية يرجّع للخلف على الشاشات الكبيرة فقط.
  // على الجوال يسبب رجوعًا عرضيًا أثناء الكتابة، فنستبدله بزر رجوع ظاهر.
  function handleBackdropClick() {
    if (!onBack) return;
    if (window.matchMedia("(max-width: 639px)").matches) return;
    onBack();
  }

  return (
    <main
      dir="rtl"
      onClick={handleBackdropClick}
      className={`min-h-dvh bg-slate-950 px-3 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-10 lg:px-8 ${
        onBack ? "cursor-pointer" : ""
      }`}
    >
      <div className="pointer-events-none mx-auto flex max-w-6xl items-start justify-center sm:min-h-[calc(100dvh-5rem)] sm:items-center">
        {/* البوكس فقط: تفعيل التفاعل وإيقاف الرجوع عند الضغط داخله */}
        <section
          onClick={(e) => e.stopPropagation()}
          className="pointer-events-auto grid w-full cursor-default overflow-hidden rounded-2xl border border-white/10 bg-white shadow-2xl sm:rounded-3xl lg:grid-cols-[1.05fr_0.95fr]"
        >
          {/* الفورم أولًا دائمًا */}
          <div className="p-5 sm:p-10 lg:order-1 lg:p-14">
            {/* شريط مدمج للجوال والتابلت (بدل كرت التسويق الكبير) */}
            <div className="mb-6 flex items-center justify-between gap-3 lg:hidden">
              {onBack ? (
                <button
                  type="button"
                  onClick={onBack}
                  aria-label="رجوع / Back"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition hover:bg-slate-50 active:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                >
                  <ArrowRight size={20} />
                </button>
              ) : (
                <span aria-hidden="true" />
              )}

              <div className="min-w-0 text-end" dir="ltr">
                <p className="text-lg font-black leading-none text-slate-950">KAFU AI</p>
                <p className="mt-1 truncate text-[11px] font-bold tracking-[0.14em] text-emerald-700">
                  {eyebrow}
                </p>
              </div>

              {/* h1 للقارئات الصوتية فقط، لأن العنوان المرئي صار داخل الفورم */}
              <h1 className="sr-only">{title}</h1>
            </div>

            {children}
          </div>

          {/* كرت التسويق: شاشات كبيرة فقط */}
          <aside className="hidden flex-col justify-between bg-slate-900 p-14 text-white lg:order-2 lg:flex lg:min-h-full">
            <div>
              <p className="text-sm font-bold tracking-[0.16em] text-emerald-400">
                {eyebrow}
              </p>

              <h1 className="mt-5 max-w-xl text-4xl font-black leading-tight">
                {title}
              </h1>

              <p className="mt-5 max-w-xl text-base leading-7 text-slate-300">
                {description}
              </p>
            </div>

            <div className="mt-12 border-t border-white/10 pt-6">
              <p className="text-sm font-semibold text-slate-200">
                KAFU AI Enterprise
              </p>

              <p className="mt-2 text-xs leading-6 text-slate-400">
                بيئة مؤسسية آمنة لإدارة المعرفة والقرارات
                والعمليات والاتصالات.
              </p>
            </div>
          </aside>
        </section>
      </div>
    </main>
  );
}