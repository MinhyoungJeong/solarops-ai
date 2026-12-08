"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { queryAgent } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { translate } from "@/lib/i18n-dict";
import { SimulatedBadge } from "./SimulatedBadge";

type ChatMessage = {
  role: "user" | "agent";
  text: string;
  kind?: "starter" | "error";
  recommendedPanels?: string[];
  toolsCalled?: string[];
};

const starter: ChatMessage = {
  role: "agent",
  kind: "starter",
  text: "",
};

export function AgentChat() {
  const { t, lang } = useI18n();
  const [question, setQuestion] = useState(translate("en", "agent.p2"));
  const [messages, setMessages] = useState<ChatMessage[]>([starter]);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    setQuestion((current) => {
      const prompts = ["agent.p1", "agent.p2", "agent.p3"];
      const match = prompts.find((key) => current === translate("en", key) || current === translate("ko", key));
      return match ? translate(lang, match) : current;
    });
  }, [lang]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || pending) return;

    setMessages((current) => [...current, { role: "user", text: trimmed }]);
    setQuestion("");
    setPending(true);

    try {
      const reply = await queryAgent(trimmed);
      setMessages((current) => [
        ...current,
        {
          role: "agent",
          text: reply.answer,
          recommendedPanels: reply.recommended_panels,
          toolsCalled: reply.tools_called,
        },
      ]);
    } catch {
      setMessages((current) => [
        ...current,
        {
          role: "agent",
          kind: "error",
          text: "",
        },
      ]);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1.4fr_0.8fr]">
      <section className="flex min-h-[520px] flex-col rounded-card border border-black/[0.06] bg-white">
        <div className="flex items-center justify-between border-b border-black/[0.06] px-5 py-4">
          <div>
            <p className="text-xs uppercase tracking-[0.16em] text-muted">
              {t("agent.kicker")}
            </p>
            <h1 className="mt-1 text-xl font-bold text-ink">{t("agent.title")}</h1>
          </div>
          <SimulatedBadge />
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {messages.map((message, index) => (
            <article
              key={`${message.role}-${index}`}
              className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-6 ${
                message.role === "user"
                  ? "ml-auto bg-ink text-white"
                  : "bg-card text-ink"
              }`}
            >
              <p>{message.kind === "starter" ? t("agent.starter") : message.kind === "error" ? t("agent.error") : message.text}</p>
              {message.recommendedPanels?.length ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {message.recommendedPanels.map((panelId) => (
                    <Link
                      key={panelId}
                      href={`/dashboard/${panelId}`}
                      className="rounded-full bg-white px-2.5 py-1 text-xs font-medium text-ink"
                    >
                      {panelId}
                    </Link>
                  ))}
                </div>
              ) : null}
            </article>
          ))}
          {pending ? (
            <p className="text-sm text-muted">{t("agent.pending")}</p>
          ) : null}
        </div>
        <form
          onSubmit={handleSubmit}
          className="border-t border-black/[0.06] p-4"
        >
          <div className="flex gap-2">
            <input
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder={t("agent.placeholder")}
              className="flex-1 rounded-full border border-black/[0.08] px-4 py-3 text-sm outline-none ring-amber/30 focus:ring-2"
            />
            <button
              type="submit"
              className="rounded-full bg-amber px-5 py-3 text-sm font-medium text-white"
            >
              {t("agent.send")}
            </button>
          </div>
        </form>
      </section>
      <aside className="space-y-4">
        <div className="rounded-card border border-black/[0.06] bg-white p-5">
          <p className="text-xs uppercase tracking-[0.16em] text-muted">
            {t("agent.tools")}
          </p>
          <ul className="mt-4 space-y-2 text-sm text-ink">
            {(messages.at(-1)?.toolsCalled ?? ["get_panels"]).map((tool) => (
              <li key={tool} className="rounded-xl bg-card px-3 py-2">
                {tool}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-card border border-black/[0.06] bg-white p-5">
          <p className="text-xs uppercase tracking-[0.16em] text-muted">
            {t("agent.prompts")}
          </p>
          <div className="mt-4 space-y-2">
            {(["agent.p1", "agent.p2", "agent.p3"] as const).map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => setQuestion(t(prompt))}
                className="block w-full rounded-xl border border-black/[0.06] px-3 py-2 text-left text-sm text-ink"
              >
                {t(prompt)}
              </button>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}
