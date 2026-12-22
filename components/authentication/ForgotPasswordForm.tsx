"use client";

import {
  FormEvent,
  useState,
} from "react";
import Link from "next/link";

import {
  getBrowserAuthenticationService,
} from "../../src/enterprise/authentication/authenticationRuntime";

export default function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [errorMessage, setErrorMessage] =
    useState("");
  const [isSubmitted, setIsSubmitted] =
    useState(false);
  const [isSubmitting, setIsSubmitting] =
    useState(false);

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    setErrorMessage("");
    setIsSubmitting(true);

    try {
      const redirectTo =
        `${window.location.origin}/auth/callback` +
        "?next=/reset-password";

      await getBrowserAuthenticationService()
        .requestPasswordReset(
          email.trim(),
          redirectTo,
        );

      setIsSubmitted(true);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "تعذر إرسال رابط استعادة كلمة المرور.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  if (isSubmitted) {
    return (
      <div className="mx-auto max-w-md">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 sm:p-6">
          <p className="text-sm font-bold text-emerald-800">
            تم إرسال رابط الاستعادة
          </p>

          <h2 className="mt-3 text-xl font-black text-slate-950 sm:text-2xl">
            تحقق من بريدك الإلكتروني
          </h2>

          <p className="mt-4 text-sm leading-7 text-slate-600">
            أرسلنا تعليمات تحديث كلمة المرور إلى:
          </p>

          <p
            dir="ltr"
            className="mt-2 break-all text-sm font-bold text-slate-900"
          >
            {email}
          </p>
        </div>

        <Link
          href="/login"
          className="mt-6 inline-flex h-12 w-full items-center justify-center rounded-xl bg-emerald-700 px-5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-800 active:bg-emerald-900"
        >
          العودة إلى تسجيل الدخول
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md">
      <div>
        <p className="text-sm font-bold text-emerald-700">
          استعادة الحساب
        </p>

        <h2 className="mt-2 text-2xl font-black text-slate-950 sm:mt-3 sm:text-3xl">
          نسيت كلمة المرور؟
        </h2>

        <p className="mt-2 text-sm leading-7 text-slate-500 sm:mt-3">
          أدخل بريدك الإلكتروني وسنرسل لك رابطًا آمنًا
          لتحديث كلمة المرور.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="mt-6 space-y-4 sm:mt-8 sm:space-y-5"
      >
        <div>
          <label
            htmlFor="email"
            className="mb-2 block text-sm font-bold text-slate-700"
          >
            البريد الإلكتروني
          </label>

          {/* text-base (16px) كي لا يكبّر iOS الصفحة عند التركيز */}
          <input
            id="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="send"
            required
            value={email}
            onChange={(event) =>
              setEmail(event.target.value)
            }
            className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-left text-base text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
            dir="ltr"
          />
        </div>

        {errorMessage ? (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700"
          >
            {errorMessage}
          </div>
        ) : null}

        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex h-12 w-full items-center justify-center rounded-xl bg-emerald-700 px-5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-800 active:bg-emerald-900 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-200 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 disabled:shadow-none"
        >
          {isSubmitting
            ? "جارٍ إرسال الرابط..."
            : "إرسال رابط الاستعادة"}
        </button>
      </form>

      <Link
        href="/login"
        className="mt-4 flex min-h-11 items-center justify-center text-sm font-bold text-emerald-700 hover:text-emerald-800 sm:mt-6"
      >
        العودة إلى تسجيل الدخول
      </Link>
    </div>
  );
}