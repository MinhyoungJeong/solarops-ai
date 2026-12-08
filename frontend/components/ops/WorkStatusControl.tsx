"use client";

import { useEffect, useRef, useState } from "react";
import { saveWorkStatus } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import type { WorkStatus } from "@/lib/types";

const OPTIONS: WorkStatus[] = ["todo", "in_progress", "done", "cancelled"];

function StatusIcon({ status }: { status: WorkStatus }) {
  if (status === "in_progress") {
    return (
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0 text-orange-600" aria-hidden>
        <circle cx="8" cy="8" r="5.25" fill="none" stroke="currentColor" strokeWidth="1.5" opacity="0.35" />
        <circle
          cx="8"
          cy="8"
          r="5.25"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeDasharray="18 16"
          transform="rotate(-90 8 8)"
        />
      </svg>
    );
  }
  if (status === "done") {
    return (
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden>
        <circle cx="8" cy="8" r="5.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M5.1 8.2 L7.1 10.1 L10.9 6.1" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (status === "cancelled") {
    return (
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0 text-red-700" aria-hidden>
        <circle cx="8" cy="8" r="5.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M5.7 5.7 L10.3 10.3 M10.3 5.7 L5.7 10.3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden>
      <circle cx="8" cy="8" r="5.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

export function WorkStatusMark({ status }: { status: WorkStatus }) {
  const { t } = useI18n();
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-medium leading-4 text-ink">
      <StatusIcon status={status} />
      {t(`work.${status}`)}
    </span>
  );
}

export function WorkStatusControl({
  scenarioId,
  status,
  onSaved,
  layout = "stack",
  commit = true,
  onPreview,
}: {
  scenarioId: string;
  status: WorkStatus;
  onSaved: () => void;
  layout?: "stack" | "inline";
  commit?: boolean;
  onPreview?: (status: WorkStatus) => void;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menuBox, setMenuBox] = useState<{ top: number; left: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const { t } = useI18n();

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const choose = async (next: WorkStatus) => {
    if (next === status) {
      setOpen(false);
      return;
    }
    if (!commit) {
      onPreview?.(next);
      setOpen(false);
      return;
    }
    setPending(true);
    setError(null);
    try {
      await saveWorkStatus(scenarioId, next);
      setOpen(false);
      onSaved();
    } catch {
      setError("work.err");
    } finally {
      setPending(false);
    }
  };

  return (
    <div
      ref={rootRef}
      className="relative"
      onClick={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${t("worklist.status")}: ${t(`work.${status}`)}`}
        disabled={pending}
        ref={buttonRef}
        onClick={() => {
          const rect = buttonRef.current?.getBoundingClientRect();
          if (rect) {
            setMenuBox({ top: rect.bottom + 4, left: Math.max(8, rect.right - 144) });
          }
          setOpen((value) => !value);
        }}
        className={`inline-flex max-w-full items-center rounded-md px-0.5 py-0.5 font-medium text-ink hover:bg-black/[0.04] disabled:opacity-60 ${
          layout === "stack" ? "flex-col gap-0.5 text-[10px] leading-3" : "gap-1.5 px-1.5 py-1 text-sm leading-5"
        }`}
      >
        <StatusIcon status={status} />
        <span className="whitespace-nowrap">{t(`work.${status}`)}</span>
      </button>
      {open ? (
        <ul
          role="listbox"
          aria-label={t("worklist.status")}
          style={{ top: menuBox?.top ?? 0, left: menuBox?.left ?? 0 }}
          className="fixed z-30 w-36 rounded-md border border-black/10 bg-white py-1 shadow-lg"
        >
          {OPTIONS.map((item) => (
            <li key={item}>
              <button
                type="button"
                role="option"
                aria-selected={item === status}
                onClick={() => void choose(item)}
                className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-xs text-ink hover:bg-black/[0.04]"
              >
                <StatusIcon status={item} />
                <span className="flex-1">{t(`work.${item}`)}</span>
                {item === status ? <span aria-hidden>✓</span> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {error ? <span className="block text-[10px] text-red-700">{t(error)}</span> : null}
    </div>
  );
}
