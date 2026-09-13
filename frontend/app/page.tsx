import Link from "next/link";
import { HeroWheel } from "@/components/HeroWheel";
import { SiteHeader } from "@/components/SiteHeader";

export default function HomePage() {
  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto grid min-h-[calc(100vh-4rem)] max-w-6xl items-center gap-12 px-5 py-16 sm:px-8 lg:grid-cols-[1fr_1.05fr] lg:py-0">
        <section className="max-w-xl">
          <p className="text-xs uppercase tracking-[0.22em] text-muted">
            Operations
          </p>
          <h1 className="mt-6 font-display text-5xl leading-[1.05] text-ink sm:text-6xl">
            Your site.
            <br />
            Your intelligence.
            <br />
            Your plan, delivered.
          </h1>
          <p className="mt-6 max-w-md text-base leading-7 text-muted">
            태양광 패널 열화상 이상탐지부터 발전영향 시뮬레이션, 시간제약
            유지보수 최적화, AI Agent까지 한 화면에서 이어집니다.
          </p>
          <Link
            href="/login"
            className="mt-10 inline-flex items-center gap-2 rounded-full bg-amber px-5 py-3 text-sm font-medium text-white"
          >
            Get started
            <span className="grid h-7 w-7 place-items-center rounded-full bg-white/15 text-xs">
              →
            </span>
          </Link>
        </section>
        <HeroWheel />
      </main>
    </div>
  );
}
