"use client";

import { LoaderCircle, MessageSquarePlus, Send } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { useT } from "@/shared/i18n/I18nProvider";
import { api, ApiError } from "@/shared/lib/api";
import { Button } from "@/shared/ui/Button";
import { LogoMark } from "@/shared/ui/Logo";
import { Alert } from "@/shared/ui/States";
import { AGENTS, type AgentKey } from "./agents";
import { actionBody, type LogisticsProposal } from "./types";

type Msg = { role: "user" | "assistant"; content: string; actions?: LogisticsProposal[] };

export function AssistantView() {
  const t = useT();
  const [agent, setAgent] = useState<AgentKey>("audit");
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<Record<string, string>>({});
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const placeholder = t(AGENTS.find((a) => a.key === agent)?.example ?? AGENTS[0].example);

  function scrollDown() {
    requestAnimationFrame(() => listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" }));
  }

  function clearChat() {
    setMessages([]);
    setError(null);
    inputRef.current?.focus();
  }

  async function send(raw?: string) {
    const content = (raw ?? text).trim();
    if (!content || busy) return;
    const next: Msg[] = [...messages, { role: "user", content }];
    setMessages(next);
    setText("");
    setBusy(true);
    setError(null);
    scrollDown();
    try {
      const res = await api<{ reply: string; agent: AgentKey; actions?: LogisticsProposal[] }>("/agents/chat", {
        method: "POST",
        json: { agent: "auto", messages: next },
      });
      if (res.agent) setAgent(res.agent);
      setMessages([...next, { role: "assistant", content: res.reply, actions: res.actions }]);
      scrollDown();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("Xatolik yuz berdi"));
      setMessages(next);
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  async function confirm(key: string, action: LogisticsProposal) {
    if (confirmKey || confirmed[key]) return;
    setConfirmKey(key);
    setError(null);
    try {
      const res = await api<{ href: string }>("/insights/actions", { method: "POST", json: actionBody(action) });
      setConfirmed((prev) => ({ ...prev, [key]: res.href }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("Xatolik yuz berdi"));
    } finally {
      setConfirmKey(null);
    }
  }

  return (
    <div
      className="flex h-[calc(100dvh-5.5rem)] flex-col bg-white sm:h-[calc(100dvh-6.5rem)]"
      data-assistant
    >
      <header className="flex shrink-0 items-center gap-3 border-b border-ink-100 px-4 py-3 sm:px-5">
        <LogoMark className="size-8 shrink-0" />
        <h1 className="min-w-0 flex-1 truncate text-base font-extrabold tracking-tight text-[#32536b]">
          {t("TradeFlow agent suhbat")}
        </h1>
        {messages.length > 0 && (
          <Button type="button" variant="secondary" size="sm" onClick={clearChat} aria-label={t("Yangi suhbat")}>
            <MessageSquarePlus className="size-3.5" />
            <span className="hidden sm:inline">{t("Yangi suhbat")}</span>
          </Button>
        )}
      </header>

      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6" aria-live="polite">
        {messages.length === 0 ? (
          <div className="mx-auto flex max-w-xl flex-col items-center justify-center py-10 text-center sm:py-16">
            <LogoMark className="mb-5 size-12 opacity-90" />
            <p className="text-sm text-ink-500">{t("Savolingizni yozing")}</p>
            <div className="mt-6 flex w-full flex-wrap justify-center gap-2">
              {AGENTS.map((a) => (
                <button
                  key={a.key}
                  type="button"
                  onClick={() => void send(t(a.example))}
                  className="rounded-full border border-ink-200 bg-ink-50/80 px-3 py-1.5 text-left text-xs font-medium text-ink-700 transition hover:border-ink-300 hover:bg-white"
                >
                  {t(a.example)}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <ul className="mx-auto max-w-2xl space-y-4">
            {messages.map((m, i) => (
              <li key={`${m.role}-${i}`} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                {m.role === "assistant" && (
                  <span className="mr-2 mt-1 grid size-7 shrink-0 place-items-center">
                    <LogoMark className="size-5" />
                  </span>
                )}
                <div
                  className={`max-w-[min(100%,36rem)] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                    m.role === "user"
                      ? "rounded-br-md bg-[#32536b] text-white"
                      : "rounded-bl-md bg-ink-50 text-ink-900"
                  }`}
                >
                  {m.content}
                  {m.actions && m.actions.length > 0 && (
                    <ul className="mt-3 space-y-2 whitespace-normal border-t border-ink-200 pt-3">
                      <li className="text-xs text-ink-500">{t("Bu amal yozilmagan — tasdiqlang")}</li>
                      {m.actions.map((action, j) => {
                        const key = `${i}-${j}`;
                        const href = confirmed[key];
                        return (
                          <li key={key} data-proposal={action.type} className="rounded-xl bg-white px-3 py-2 ring-1 ring-ink-200">
                            <p className="text-xs font-semibold text-ink-900">{action.label}</p>
                            <p className="mt-0.5 text-xs text-ink-500">{action.detail}</p>
                            <div className="mt-2">
                              {href ? (
                                <Link href={href} className="text-xs font-semibold text-brand-700 hover:text-brand-800">
                                  {t("Ochish")}
                                </Link>
                              ) : (
                                <Button
                                  size="sm"
                                  data-confirm={action.type}
                                  disabled={confirmKey === key}
                                  onClick={() => void confirm(key, action)}
                                >
                                  {confirmKey === key ? t("Yuklanmoqda…") : t("Tasdiqlash")}
                                </Button>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </li>
            ))}
            {busy && (
              <li className="flex items-center gap-2 text-sm text-ink-500">
                <LoaderCircle className="size-4 animate-spin text-brand-600" />
                {t("Ma'lumot olinmoqda…")}
              </li>
            )}
          </ul>
        )}
      </div>

      <footer className="shrink-0 border-t border-ink-100 px-4 py-3 sm:px-5">
        {error && (
          <div className="mx-auto mb-2 max-w-2xl">
            <Alert>{error}</Alert>
          </div>
        )}
        <form
          className="mx-auto flex max-w-2xl items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <label className="sr-only" htmlFor="assistant-input">
            {t("Savolingizni yozing")}
          </label>
          <textarea
            id="assistant-input"
            ref={inputRef}
            rows={2}
            value={text}
            disabled={busy}
            placeholder={placeholder}
            className="input min-h-[3.25rem] flex-1 resize-none py-2.5 text-sm"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
          />
          <Button type="submit" className="h-[3.25rem] shrink-0" disabled={busy || !text.trim()}>
            {busy ? <LoaderCircle className="size-4 animate-spin" /> : <Send className="size-4" />}
            {t("Yuborish")}
          </Button>
        </form>
      </footer>
    </div>
  );
}
