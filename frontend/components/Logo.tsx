import Link from "next/link";

type LogoProps = {
  href?: string;
  tone?: "light" | "dark";
  className?: string;
};

export function Logo({ href = "/", tone = "light", className = "" }: LogoProps) {
  const color = tone === "light" ? "text-white" : "text-ink";

  return (
    <Link
      href={href}
      className={`inline-flex items-baseline font-medium tracking-[0.18em] ${color} ${className}`}
    >
      SolarOps-ai
    </Link>
  );
}
