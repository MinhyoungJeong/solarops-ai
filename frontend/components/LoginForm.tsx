"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/lib/i18n";

export function LoginForm() {
  const { t } = useI18n();
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    router.push("/dashboard");
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <label className="block">
        <span className="mb-2 block text-xs uppercase tracking-[0.16em] text-muted">
          {t("login.email")}
        </span>
        <input
          type="email"
          name="email"
          required
          defaultValue="operator@solarops.ai"
          className="w-full rounded-2xl border border-black/[0.08] bg-white px-4 py-3 text-ink outline-none ring-amber/30 focus:ring-2"
        />
      </label>
      <label className="block">
        <span className="mb-2 block text-xs uppercase tracking-[0.16em] text-muted">
          {t("login.password")}
        </span>
        <input
          type="text"
          name="demo-code"
          autoComplete="off"
          spellCheck={false}
          required
          defaultValue="password"
          className="mock-secret w-full rounded-2xl border border-black/[0.08] bg-white px-4 py-3 text-ink outline-none ring-amber/30 focus:ring-2"
        />
      </label>
      <p className="text-sm text-muted">
        {t("login.mock")}
      </p>
      <button
        type="submit"
        disabled={submitting}
        className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-amber px-5 py-3 text-sm font-medium text-white disabled:opacity-70"
      >
        {submitting ? t("login.entering") : t("nav.getStarted")}
        <span className="grid h-6 w-6 place-items-center rounded-full bg-white/15 text-xs">
          →
        </span>
      </button>
    </form>
  );
}
