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
      <div className="mx-auto flex h-20 max-w-[1600px] items-center justify-between px-6 sm:px-8">
        <Logo className="text-[1.65rem] leading-none md:text-3xl" />
        <nav className="hidden items-center gap-10 text-base tracking-wide text-white/80 md:flex">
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
        <div className="flex items-center gap-3 sm:gap-4">
          {variant === "marketing" ? (
            <>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-full bg-amber px-5 py-2.5 text-base font-medium text-white"
              >
                Get started
                <span className="grid h-7 w-7 place-items-center rounded-full bg-white/15 text-sm">
                  →
                </span>
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-base font-medium text-ink"
              >
                Login
                <span className="text-sm">→</span>
              </Link>
            </>
          ) : (
            <>
              <span className="hidden text-sm tracking-wide text-white/55 sm:inline">
                Operator
              </span>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-base font-medium text-ink"
              >
                Login
                <span className="text-sm">→</span>
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
