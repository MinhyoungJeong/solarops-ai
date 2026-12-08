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
      className={`inline-flex items-baseline font-mono font-bold tracking-tight ${color} ${className}`}
    >
      SolarOps<span className="text-amber">AI</span>
    </Link>
  );
}
