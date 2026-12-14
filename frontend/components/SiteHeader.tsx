"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useI18n } from "@/lib/i18n";
import type { Lang } from "@/lib/i18n-dict";
import { Logo } from "./Logo";

type SiteHeaderProps = {
  variant?: "marketing" | "app";
};

export function SiteHeader({ variant = "marketing" }: SiteHeaderProps) {
  const { t } = useI18n();
  const pathname = usePathname();
  const links =
    variant === "app"
      ? [
          { href: "/dashboard", label: t("nav.dashboard") },
          { href: "/dashboard/agent", label: t("nav.agent") },
          { href: "/dashboard/assets", label: t("nav.assets") },
          { href: "/dashboard/reports", label: t("nav.reports") },
        ]
      : [
          { href: "/dashboard", label: t("nav.detection") },
          { href: "/dashboard", label: t("nav.simulation") },
          { href: "/dashboard/agent", label: t("nav.agent") },
        ];

  return (
    <header className="sticky top-0 z-30 shrink-0 bg-charcoal text-white">
      <div className="mx-auto flex h-20 max-w-[1600px] items-center justify-between px-6 sm:px-8">
        <Logo className="text-[1.65rem] leading-none md:text-3xl" />
        <nav className="hidden items-center gap-10 text-base font-medium tracking-wide text-white/80 md:flex">
          {links.map((link) => (
            <Link
              key={`${link.href}-${link.label}`}
              href={link.href}
              aria-current={variant === "app" && pathname === link.href ? "page" : undefined}
              className={`transition-colors hover:text-white ${variant === "app" && pathname === link.href ? "text-white" : ""}`}
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-3 sm:gap-4">
          <LanguageButton />
          {variant === "marketing" ? (
            <>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-full bg-amber px-5 py-2.5 text-base font-medium text-white"
              >
                {t("nav.getStarted")}
                <span className="grid h-7 w-7 place-items-center rounded-full bg-white/15 text-sm">
                  →
                </span>
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-base font-medium text-ink"
              >
                {t("nav.login")}
                <span className="text-sm">→</span>
              </Link>
            </>
          ) : (
            <>
              <span className="hidden text-sm tracking-wide text-white/55 sm:inline">
                {t("nav.operator")}
              </span>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-base font-medium text-ink"
              >
                {t("nav.login")}
                <span className="text-sm">→</span>
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

function LanguageButton() {
  const { lang, setLang, t } = useI18n();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function close(event: MouseEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  function choose(next: Lang) {
    setLang(next);
    setOpen(false);
  }

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-label={t("nav.language")}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-sm font-medium tracking-wide text-white/80 transition-colors hover:text-white"
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden>
          <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <ellipse cx="12" cy="12" rx="4" ry="9" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path d="M3 12h18M4.8 8h14.4M4.8 16h14.4" fill="none" stroke="currentColor" strokeWidth="1.6" />
        </svg>
        {lang === "ko" ? "KO" : "EN"}
      </button>
      {open ? (
        <ul role="listbox" className="absolute right-0 z-40 mt-2 w-44 overflow-hidden rounded-xl bg-white py-1 text-sm text-ink shadow-lg">
          {(["en", "ko"] as const).map((item) => (
            <li key={item}>
              <button
                type="button"
                role="option"
                aria-selected={lang === item}
                onClick={() => choose(item)}
                className={`block w-full px-3 py-2 text-left hover:bg-black/[0.04] ${lang === item ? "font-medium" : ""}`}
              >
                {item === "en" ? t("nav.lang.en") : t("nav.lang.ko")}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
