"use client";

import Link from "next/link";
import { HeroWheel } from "@/components/HeroWheel";
import { SiteHeader } from "@/components/SiteHeader";
import { useI18n } from "@/lib/i18n";

export default function HomePage() {
  const { t } = useI18n();
  return (
    <div className="min-h-screen">
      <SiteHeader />
      <section
        className="relative min-h-[calc(100vh-4rem)] overflow-x-clip bg-cover bg-no-repeat bg-[center_68%]"
        style={{
          backgroundImage: "url('/soren-h-omfN1pW-n2Y-unsplash.jpg')",
        }}
      >
        <div
          aria-hidden
          className="hero-overlay pointer-events-none absolute inset-0"
        />
        <main className="relative z-10 mx-auto grid min-h-[calc(100vh-4rem)] max-w-6xl items-center gap-12 px-5 py-16 sm:px-8 lg:grid-cols-[1fr_1.05fr] lg:py-0">
          <section className="max-w-xl">
            <p className="text-xs uppercase tracking-[0.22em] text-muted">
              {t("home.kicker")}
            </p>
            <p className="mt-5 font-sans text-5xl font-extrabold leading-none tracking-tight text-ink sm:text-6xl">
              SolarOps<span className="text-amber">AI</span>
            </p>
            <h1 className="mt-5 font-display text-2xl leading-snug text-ink sm:text-3xl">
              {t("home.line1")}
              <br />
              {t("home.line2")}
              <br />
              {t("home.line3")}
            </h1>
            <p className="mt-6 max-w-md text-base leading-7 text-muted">
              {t("home.body")}
            </p>
            <Link
              href="/login"
              className="mt-10 inline-flex items-center gap-2 rounded-full bg-amber px-5 py-3 text-sm font-medium text-white"
            >
              {t("nav.getStarted")}
              <span className="grid h-7 w-7 place-items-center rounded-full bg-white/15 text-xs">
                →
              </span>
            </Link>
          </section>
          <HeroWheel />
        </main>
      </section>
    </div>
  );
}
