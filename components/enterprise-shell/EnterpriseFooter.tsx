"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type PointerEvent } from "react";
import { useLocalization } from "@/components/localization/LocalizationContext";
import { supabase } from "@/lib/supabase";

const YEAR = new Date().getFullYear();
const LINKS = [["platform", "المنصة", "Platform"], ["flows", "سير العمل", "Workflows"], ["roles", "لمن المنصة", "Who it's for"], ["faq", "الأسئلة", "FAQ"]];

const CSS = `
.kf{--c:var(--brand-primary,#2563eb);background:color-mix(in srgb,var(--c) 38%,#020617);color:#fff;overflow:hidden}
.kf .w{max-width:1140px;margin:auto;padding:4rem 1.25rem 1rem;display:flex;flex-wrap:wrap;gap:2rem;justify-content:space-between;align-items:center}
.kf nav{display:flex;flex-wrap:wrap;gap:1.5rem;font-weight:700}
.kf a:hover{text-decoration:underline;text-underline-offset:6px}
.kf .cta{background:#fff;color:#0f172a;padding:.8rem 1.6rem;border-radius:14px;font-weight:800}
.kf .stage{position:relative;display:grid;place-items:center;grid-template-columns:100%;min-height:clamp(220px,38vw,440px);user-select:none;touch-action:pan-y;--x:50%;--y:50%}
.kf .logo{grid-area:1/1;width:min(92%,900px);height:auto}
.kf .dim{opacity:.07}
.kf .lit{opacity:0;transition:opacity .4s;width:100%;height:100%;align-self:stretch;display:grid;place-items:center;grid-template-columns:100%;-webkit-mask-image:radial-gradient(circle 170px at var(--x) var(--y),#000 35%,transparent);mask-image:radial-gradient(circle 170px at var(--x) var(--y),#000 35%,transparent)}
.kf .slogan{position:absolute;bottom:1rem;font-weight:800;font-size:clamp(1.1rem,3vw,1.7rem);opacity:0;translate:0 20px;transition:.5s;text-align:center}
.kf .stage:hover .lit,.kf .stage:hover .slogan{opacity:1;translate:0 0}
@media(hover:none){.kf .slogan,.kf .lit{opacity:1;translate:0 0}}
.kf small{display:block;text-align:center;padding:1rem;opacity:.7;border-top:1px solid #ffffff1f}
.kf-mini{display:flex;flex-wrap:wrap;justify-content:space-between;gap:.5rem;padding:1rem 1.5rem;font-size:.85rem;color:var(--text-secondary,#475569);border-top:1px solid var(--border-default,#e2e8f0)}
`;

function spotlight(e: PointerEvent<HTMLDivElement>) {
  const box = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--x", `${e.clientX - box.left}px`);
  e.currentTarget.style.setProperty("--y", `${e.clientY - box.top}px`);
}

export default function EnterpriseFooter() {
  const { locale } = useLocalization();
  const ar = locale === "ar";
  const dir = ar ? "rtl" : "ltr";
  const logo = ar ? "/brand/kafu-logo-ar-v2.png" : "/brand/kafu-logo-en.png";
  const rights = ar ? `© ${YEAR} KAFU AI. جميع الحقوق محفوظة.` : `© ${YEAR} KAFU AI. All rights reserved.`;
  const [loggedIn, setLoggedIn] = useState(false);

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setLoggedIn(Boolean(data.session)));
    const { data } = supabase.auth.onAuthStateChange((_e, session) => setLoggedIn(Boolean(session)));
    return () => data.subscription.unsubscribe();
  }, []);

  if (loggedIn) {
    return (
      <footer className="kf-mini" dir={dir}>
        <style>{CSS}</style>
        <span>{rights}</span>
        <span dir="ltr">KAFU AI · V1.0</span>
      </footer>
    );
  }

  return (
    <footer className="kf" dir={dir}>
      <style>{CSS}</style>
      <div className="w">
        <nav>{LINKS.map(([id, a, e]) => <Link key={id} href={`/#${id}`}>{ar ? a : e}</Link>)}</nav>
        <Link href="/book-demo" className="cta">{ar ? "احجز عرضًا توضيحيًا" : "Book a demo"}</Link>
      </div>
      <div className="stage" onPointerMove={spotlight}>
        <Image unoptimized className="logo dim" src={logo} alt="KAFU AI" width={1774} height={887} />
        <div className="lit" style={{ gridArea: "1 / 1" }} aria-hidden="true">
          <Image unoptimized className="logo" src={logo} alt="" width={1774} height={887} />
        </div>
        <p className="slogan">{ar ? "كل موظف يستاهل كلمة كفو" : "Every employee deserves a “kafu”"}</p>
      </div>
      <small>{rights}</small>
    </footer>
  );
}