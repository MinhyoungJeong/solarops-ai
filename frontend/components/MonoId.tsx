import type { ReactNode } from "react";

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function withMonoIds(text: string, ids: Array<string | null | undefined>): ReactNode {
  const needles = Array.from(new Set(ids.filter((id): id is string => Boolean(id && id.trim() && id !== "—")))).sort(
    (a, b) => b.length - a.length,
  );
  if (needles.length === 0) return text;
  const pattern = new RegExp(`(?<![A-Za-z0-9-])(${needles.map(escapeRegExp).join("|")})(?![A-Za-z0-9-])`, "g");
  const parts = text.split(pattern);
  if (parts.length === 1) return text;
  return parts.map((part, index) =>
    needles.includes(part) ? (
      <span key={`${index}-${part}`} className="font-mono">
        {part}
      </span>
    ) : (
      part
    ),
  );
}
