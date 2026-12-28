"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, Eye, EyeOff, Lock, Mail, MailCheck, RefreshCw } from "lucide-react";
import { useLocalization } from "@/components/localization/LocalizationContext";
import { getBrowserAuthenticationService } from "../../src/enterprise/authentication/authenticationRuntime";

const CONTENT = {
  ar: {
    title: "أهلًا فيك من جديد", subtitle: "سجّل دخولك بإيميل العمل وكلمة المرور.",
    alerts: {
      accountCreatedTitle: "تم إنشاء الحساب بنجاح",
      accountCreatedDesc: "أرسلنا رسالة تأكيد إلى بريدك الإلكتروني. افتح الرسالة واضغط على رابط التفعيل قبل تسجيل الدخول.",
      resending: "جارٍ إعادة الإرسال...", resendBtn: "إعادة إرسال رسالة التفعيل",
      passwordUpdatedTitle: "تم تحديث كلمة المرور", passwordUpdatedDesc: "يمكنك الآن تسجيل الدخول باستخدام كلمة المرور الجديدة.",
    },
    form: {
      emailLabel: "إيميل العمل", passwordLabel: "كلمة المرور", hidePassword: "إخفاء كلمة المرور", showPassword: "إظهار كلمة المرور",
      forgotPassword: "نسيت كلمة المرور؟", loggingIn: "جارٍ تسجيل الدخول...", submit: "تسجيل الدخول",
    },
    footer: { question: "ما عندكم حساب؟ ", link: "احجز عرضًا توضيحيًا" },
    messages: {
      loginError: "تعذر تسجيل الدخول. تحقق من البيانات وحاول مجددًا.",
      emailRequired: "أدخل بريدك الإلكتروني أولًا لإعادة إرسال رسالة التفعيل.",
      resendSuccess: "تمت إعادة إرسال رسالة التفعيل. تحقق من صندوق الوارد والبريد غير المرغوب فيه.",
      resendError: "تعذر إعادة إرسال رسالة التفعيل. حاول مجددًا.",
    },
  },
  en: {
    title: "Welcome back", subtitle: "Log in with your work email and password.",
    alerts: {
      accountCreatedTitle: "Account created successfully",
      accountCreatedDesc: "We sent a confirmation email. Open the email and click the activation link before logging in.",
      resending: "Resending...", resendBtn: "Resend activation email",
      passwordUpdatedTitle: "Password updated", passwordUpdatedDesc: "You can now log in using your new password.",
    },
    form: {
      emailLabel: "Work email", passwordLabel: "Password", hidePassword: "Hide password", showPassword: "Show password",
      forgotPassword: "Forgot password?", loggingIn: "Logging in...", submit: "Log in",
    },
    footer: { question: "No account yet? ", link: "Book a demo" },
    messages: {
      loginError: "Login failed. Check your credentials and try again.",
      emailRequired: "Enter your email first to resend the activation link.",
      resendSuccess: "Activation email resent. Check your inbox and spam folder.",
      resendError: "Failed to resend activation email. Try again.",
    },
  },
} as const;

/* text-base (16px): أي حقل أقل من 16px يجعل iOS يكبّر الصفحة عند التركيز */
const fieldCls = "h-14 w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-4 text-base text-slate-900 outline-none transition focus:border-blue-600 focus:ring-4 focus:ring-blue-100";
const linkCls = "font-bold text-blue-700 hover:text-blue-900";
const noticeCls = "mt-6 flex items-start gap-3 rounded-2xl border border-blue-200 bg-blue-50 p-4 text-blue-900";

export default function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { locale } = useLocalization();
  const isArabic = locale === "ar";
  const t = isArabic ? CONTENT.ar : CONTENT.en;

  const [email, setEmail] = useState(searchParams.get("email") ?? "");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [resendMessage, setResendMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);

  const registrationRequiresConfirmation = searchParams.get("registration") === "confirmation";
  const passwordUpdated = searchParams.get("password_updated") === "true";

  // تذكّر الإيميل على هذا الجهاز
  const [remember, setRemember] = useState(false);
  useEffect(() => {
    try {
      const saved = localStorage.getItem("kafu-email");
      if (!saved) return;
      setRemember(true);
      setEmail((current) => current || saved);
    } catch {}
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setResendMessage("");
    setIsSubmitting(true);
    try {
      await getBrowserAuthenticationService().signIn({ email: email.trim(), password });
      try {
        if (remember) localStorage.setItem("kafu-email", email.trim());
        else localStorage.removeItem("kafu-email");
      } catch {}
      const requestedPath = searchParams.get("next");
      const destination = requestedPath?.startsWith("/") && !requestedPath.startsWith("//") ? requestedPath : "/dashboard";
      router.replace(destination);
      router.refresh();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : t.messages.loginError);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleResendConfirmation() {
    const normalizedEmail = email.trim();
    setErrorMessage("");
    setResendMessage("");
    if (!normalizedEmail) {
      setErrorMessage(t.messages.emailRequired);
      return;
    }
    setIsResending(true);
    try {
      await getBrowserAuthenticationService().resendConfirmationEmail(normalizedEmail, `${window.location.origin}/auth/callback`);
      setResendMessage(t.messages.resendSuccess);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : t.messages.resendError);
    } finally {
      setIsResending(false);
    }
  }

  return (
    <div dir={isArabic ? "rtl" : "ltr"} className="mx-auto w-full max-w-md text-start">
      <h2 className="mt-2 text-center text-3xl font-black text-slate-900">{t.title}</h2>
      <p className="mt-4 text-center text-sm leading-7 text-slate-500">{t.subtitle}</p>

      {registrationRequiresConfirmation ? (
        <div role="status" className={noticeCls}>
          <MailCheck className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="font-black">{t.alerts.accountCreatedTitle}</p>
            <p className="mt-2 text-sm leading-7">{t.alerts.accountCreatedDesc}</p>
            {email ? <p dir="ltr" className={`mt-2 break-all text-sm font-bold ${isArabic ? "text-right" : "text-left"}`}>{email}</p> : null}
            <button type="button" disabled={isResending} onClick={handleResendConfirmation} className={`mt-2 inline-flex min-h-11 items-center gap-2 text-sm disabled:opacity-60 ${linkCls}`}>
              <RefreshCw className={`h-4 w-4 ${isResending ? "animate-spin" : ""}`} />
              {isResending ? t.alerts.resending : t.alerts.resendBtn}
            </button>
          </div>
        </div>
      ) : null}

      {passwordUpdated ? (
        <div role="status" className={noticeCls}>
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-black">{t.alerts.passwordUpdatedTitle}</p>
            <p className="mt-1 text-sm leading-7">{t.alerts.passwordUpdatedDesc}</p>
          </div>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="mt-8 space-y-5">
        <div>
          <label htmlFor="email" className="mb-2 block text-sm font-bold text-slate-700">{t.form.emailLabel}</label>
          <div className="relative">
          <Mail aria-hidden="true" className={`pointer-events-none absolute top-1/2 h-5 w-5 -translate-y-1/2 text-blue-600 ${isArabic ? "right-4" : "left-4"}`} />
          <input
            id="email" type="email" inputMode="email" autoComplete="username" autoCapitalize="none" autoCorrect="off"
            spellCheck={false} enterKeyHint="next" required dir="ltr" value={email}
            onChange={(event) => setEmail(event.target.value)}
            className={`${fieldCls} ${isArabic ? "pr-12 text-right" : "pl-12 text-left"}`}
          />
          </div>
        </div>

        <div>
          <label htmlFor="password" className="mb-2 block text-sm font-bold text-slate-700">{t.form.passwordLabel}</label>
          <div className="relative">
            <Lock aria-hidden="true" className={`pointer-events-none absolute top-1/2 h-5 w-5 -translate-y-1/2 text-blue-600 ${isArabic ? "right-4" : "left-4"}`} />
            <input
              id="password" type={showPassword ? "text" : "password"} autoComplete="current-password" autoCapitalize="none" autoCorrect="off"
              spellCheck={false} enterKeyHint="go" required minLength={8} dir="ltr" value={password}
              onChange={(event) => setPassword(event.target.value)}
              className={`${fieldCls} ${isArabic ? "pl-14 pr-12 text-right" : "pr-14 pl-12 text-left"}`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((current) => !current)}
              aria-label={showPassword ? t.form.hidePassword : t.form.showPassword}
              aria-pressed={showPassword}
              className={`absolute top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-blue-700 ${isArabic ? "left-1" : "right-1"}`}
            >
              {showPassword ? <Eye className="h-5 w-5" /> : <EyeOff className="h-5 w-5" />}
            </button>
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <label className="flex min-h-11 items-center gap-2 text-sm font-bold text-slate-700">
              <input type="checkbox" className="h-5 w-5 accent-blue-600" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
              {isArabic ? "تذكّر إيميلي" : "Remember my email"}
            </label>
            <Link href="/forgot-password" className={`text-sm ${linkCls}`}>{t.form.forgotPassword}</Link>
          </div>
        </div>

        {resendMessage ? <div role="status" className="rounded-xl bg-blue-50 px-4 py-3 text-sm leading-6 text-blue-900">{resendMessage}</div> : null}
        {errorMessage ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700">{errorMessage}</div> : null}

        <button
          type="submit"
          style={{ color: "#fff" }}
          disabled={isSubmitting || isResending}
          className="h-14 w-full rounded-2xl bg-[var(--brand-primary,#2563eb)] px-5 font-black text-white shadow-xl shadow-blue-600/30 transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSubmitting ? t.form.loggingIn : t.form.submit}
        </button>
      </form>

    </div>
  );
}