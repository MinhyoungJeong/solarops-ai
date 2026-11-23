"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { queryAgent } from "@/lib/api";
import { SimulatedBadge } from "./SimulatedBadge";

type ChatMessage = {
  role: "user" | "agent";
  text: string;
  recommendedPanels?: string[];
  toolsCalled?: string[];
};

const starter: ChatMessage = {
  role: "agent",
  text: "Ask for a maintenance priority, a 180-minute window, or a panel-level recommendation. Detection labels come from SolarOpsPredictor; recovery kW is a literature simulation.",
};

export function AgentChat() {
  const [question, setQuestion] = useState(
    "I have 3 hours today. Where should I start?",
  );
  const [messages, setMessages] = useState<ChatMessage[]>([starter]);
  const [pending, setPending] = useState(false);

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
          text: "Could not reach POST /api/agent/query. Confirm the FastAPI server is running.",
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
              Agent
            </p>
            <h1 className="mt-1 text-xl text-ink">Maintenance copilot</h1>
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
              <p>{message.text}</p>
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
            <p className="text-sm text-muted">Reviewing the mock fleet…</p>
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
              placeholder="Which panels should we repair first?"
              className="flex-1 rounded-full border border-black/[0.08] px-4 py-3 text-sm outline-none ring-amber/30 focus:ring-2"
            />
            <button
              type="submit"
              className="rounded-full bg-amber px-5 py-3 text-sm font-medium text-white"
            >
              Send
            </button>
          </div>
        </form>
      </section>
      <aside className="space-y-4">
        <div className="rounded-card border border-black/[0.06] bg-white p-5">
          <p className="text-xs uppercase tracking-[0.16em] text-muted">
            Tools called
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
            Suggested prompts
          </p>
          <div className="mt-4 space-y-2">
            {[
              "Which panels need maintenance first?",
              "I have 3 hours today. Where should I start?",
              "Unknown anomalies only",
            ].map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => setQuestion(prompt)}
                className="block w-full rounded-xl border border-black/[0.06] px-3 py-2 text-left text-sm text-ink"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}
