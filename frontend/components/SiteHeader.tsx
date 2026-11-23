import Link from "next/link";
import { Logo } from "./Logo";

type SiteHeaderProps = {
  variant?: "marketing" | "app";
};

const marketingLinks = [
  { href: "/dashboard", label: "Detection" },
  { href: "/dashboard", label: "Simulation" },
  { href: "/dashboard/agent", label: "Agent" },
];

const appLinks = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/dashboard/agent", label: "Agent" },
];

export function SiteHeader({ variant = "marketing" }: SiteHeaderProps) {
  const links = variant === "app" ? appLinks : marketingLinks;

  return (
    <header className="sticky top-0 z-30 shrink-0 bg-charcoal text-white">
      <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between px-4 sm:px-6">
        <Logo />
        <nav className="hidden items-center gap-8 text-sm text-white/80 md:flex">
          {links.map((link) => (
            <Link
              key={`${link.href}-${link.label}`}
              href={link.href}
              className="transition-colors hover:text-white"
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2 sm:gap-3">
          {variant === "marketing" ? (
            <>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-full bg-amber px-4 py-2 text-sm font-medium text-white"
              >
                Get started
                <span className="grid h-6 w-6 place-items-center rounded-full bg-white/15 text-xs">
                  →
                </span>
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-medium text-ink"
              >
                Login
                <span className="text-xs">→</span>
              </Link>
            </>
          ) : (
            <>
              <span className="hidden text-xs tracking-wide text-white/55 sm:inline">
                Operator
              </span>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-medium text-ink"
              >
                Login
                <span className="text-xs">→</span>
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
