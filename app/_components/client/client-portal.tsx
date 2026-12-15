"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Composer } from "../assistant/composer";
import { errorText, request, send } from "../lib/api";
import { useAiConsent } from "../lib/consent";
import { date, label } from "../lib/format";
import type { ClientDraftStatus, User } from "../types";
import { NotificationBell } from "../notifications/notification-bell";
import { AiProgress, ConsentNotice, Sources, Warnings } from "../ui/ai";
import { ErrorState, useToast } from "../ui/feedback";
import { LoadingButton, Skeleton } from "../ui/loading";
import { Markdown } from "../ui/markdown";
import type { Citation } from "@/lib/ai/sources";

const CLOSED = ["RESOLVED", "CLOSED"];
type ClientMessage = { id: string; role: string; content: string; warning: string | null; citations: Citation[] };
type ClientChat = { id: string; title: string; updatedAt?: string; draft?: ClientDraftStatus | null };
type Overview = { conversations: ClientChat[]; project: { name: string; key: string }; configured: boolean };
type Thread = { id: string; messages: ClientMessage[]; draft: ClientDraftStatus | null };
const NEW: Thread = { id: "", messages: [], draft: null };

function requestText(draft: ClientDraftStatus) {
  if (draft.ticket) return `Ticket ${draft.ticket.key} · ${label(draft.ticket.status)}${draft.resolveRequestedAt && !CLOSED.includes(draft.ticket.status) ? " · resolution sent" : ""}`;
  if (draft.status === "DISMISSED") return "Reviewed by the support team, no ticket opened";
  if (draft.resolveRequestedAt) return "Resolution sent to the support team";
  return "Request sent to the support team";
}

export function ClientPortal({ user, onSignOut }: { user: User; onSignOut: () => Promise<void> }) {
  const notify = useToast();
  const [consent, accept] = useAiConsent(user.id);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [overviewError, setOverviewError] = useState("");
  const [thread, setThread] = useState<Thread>(NEW);
  const [opening, setOpening] = useState("");
  const [outgoing, setOutgoing] = useState<{ message: string; error: string | null } | null>(null);
  const [draft, setDraft] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const busy = outgoing !== null && outgoing.error === null;

  const loadOverview = useCallback(() => request<Overview>("/api/client/chat")
    .then((result) => { setOverview(result); setOverviewError(""); })
    .catch((error) => setOverviewError(errorText(error))), []);

  useEffect(() => { void loadOverview(); }, [loadOverview]);

  useEffect(() => {
    const element = list.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [thread.messages.length, outgoing]);

  // Switching chats waits for a pending answer, so it cannot land in the wrong one.
  async function open(id: string) {
    if (busy) return notify("Wait for the answer, or press Stop.", "error");
    setHistoryOpen(false);
    setOutgoing(null);
    if (!id) return setThread(NEW);
    setOpening(id);
    try {
      const result = await request<Omit<Thread, "id">>(`/api/client/chat?conversationId=${encodeURIComponent(id)}`);
      setThread({ id, ...result });
    } catch (error) {
      notify(errorText(error), "error");
    } finally {
      setOpening("");
    }
  }

  async function ask(message: string) {
    if (busy || !message.trim()) return;
    const current = new AbortController();
    controller.current = current;
    setOutgoing({ message, error: null });
    setDraft("");
    try {
      const result = await send<{ conversation: ClientChat; messages: ClientMessage[]; draft: ClientDraftStatus | null }>(
        "/api/client/chat", "POST", { message, conversationId: thread.id || undefined, consent: true }, current.signal);
      const chat = { ...result.conversation, updatedAt: new Date().toISOString(), draft: result.draft };
      setThread((previous) => ({ id: chat.id, messages: [...previous.messages, ...result.messages], draft: result.draft }));
      setOverview((previous) => previous && { ...previous, conversations: [chat, ...previous.conversations.filter((item) => item.id !== chat.id)] });
      setOutgoing(null);
    } catch (error) {
      setOutgoing({ message, error: current.signal.aborted ? "Stopped. Nothing was saved." : errorText(error) });
    }
  }

  async function submitToSupport() {
    if (!thread.id || busy) return;
    try {
      const result = await send<{ draft: ClientDraftStatus }>("/api/client/chat/submit", "POST", { conversationId: thread.id });
      const next = { ...thread.draft, ...result.draft } as ClientDraftStatus;
      setThread((previous) => ({ ...previous, draft: next }));
      setOverview((previous) => previous && { ...previous, conversations: previous.conversations.map((chat) => chat.id === thread.id ? { ...chat, draft: next } : chat) });
      notify(`Ticket ${result.draft.ticket?.key ?? ""} opened.`);
    } catch (error) {
      notify(errorText(error), "error");
    }
  }

  async function markSolved() {
    if (!thread.id || busy) return;
    try {
      await send("/api/client/chat/resolve", "POST", { conversationId: thread.id });
      const marked = { ...thread.draft, resolveRequestedAt: new Date().toISOString() } as ClientDraftStatus;
      setThread((previous) => ({ ...previous, draft: marked }));
      notify("The support team was told it is solved. They will confirm and close the ticket.");
    } catch (error) {
      notify(errorText(error), "error");
    }
  }

  const ready = Boolean(overview?.configured);
  const ticketClosed = Boolean(thread.draft?.ticket && CLOSED.includes(thread.draft.ticket.status));

  return (
    <div className="portal">
      <header className="portal-bar">
        <div className="brand brand-dark"><span className="brand-mark">ST</span><strong>{overview?.project.name ?? "Support"}</strong></div>
        <NotificationBell />
        <span className="muted">{user.name}</span>
        <LoadingButton className="btn btn-small" loadingText="Signing out…" onAction={onSignOut} onError={(text) => notify(text, "error")}>Sign out</LoadingButton>
      </header>
      <main className="content">
        {overviewError && <ErrorState message={overviewError} onRetry={() => void loadOverview()} />}
        <div className="assistant">
          <aside className={historyOpen ? "card history history-open" : "card history"}>
            <button type="button" className="btn btn-small history-toggle" aria-expanded={historyOpen} onClick={() => setHistoryOpen(!historyOpen)}>Your chats ({overview?.conversations.length ?? 0})</button>
            <div className="history-body">
              <button type="button" className="btn btn-primary" onClick={() => void open("")}>＋ New chat</button>
              {!overview && !overviewError && <Skeleton rows={4} />}
              <ul>
                {overview?.conversations.map((chat) => (
                  <li key={chat.id} className={chat.id === thread.id ? "active" : undefined}>
                    <button type="button" onClick={() => void open(chat.id)} aria-current={chat.id === thread.id ? "true" : undefined}>
                      <strong>{chat.title}</strong>
                      <span>{chat.updatedAt ? date(chat.updatedAt) : ""}{chat.draft?.ticket ? ` · ${chat.draft.ticket.key}` : ""}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {overview && !overview.conversations.length && <p className="muted">Your chats will appear here. Use a new chat for each issue.</p>}
            </div>
          </aside>
          <section className="card chat">
            <header className="chat-header">
              <h2>{overview?.conversations.find((chat) => chat.id === thread.id)?.title ?? "New chat"}</h2>
              {thread.draft && thread.draft.status !== "COLLECTING" && <span className="pill">{requestText(thread.draft)}</span>}
              {thread.draft?.ticket && !ticketClosed && !thread.draft.resolveRequestedAt && !busy && (
                <LoadingButton className="btn btn-small" loadingText="Sending…" onAction={markSolved} onError={(text) => notify(text, "error")}>Problem solved</LoadingButton>
              )}
              {thread.id && (!thread.draft || thread.draft.status === "COLLECTING") && !busy && (
                <LoadingButton className="btn btn-small btn-primary" loadingText="Opening…" onAction={submitToSupport} onError={(text) => notify(text, "error")}>Open ticket</LoadingButton>
              )}
            </header>
            <div className="chat-list" ref={list} aria-live="polite">
              {(opening || (!overview && !overviewError)) && <Skeleton rows={4} variant="text" />}
              {overview && !overview.configured && <div className="alert alert-warning">The assistant is not available yet. Contact the support team.</div>}
              {ready && !thread.id && !outgoing && (
                <div className="suggestions">
                  <p>Ask about your system, or describe a problem: what you did, what you expected and what happened. The support team sees your request.</p>
                </div>
              )}
              {thread.messages.map((message) => message.role === "assistant" ? (
                <article key={message.id} className={message.warning ? "chat-message chat-assistant chat-flagged" : "chat-message chat-assistant"}>
                  <Warnings warning={message.warning} content={message.content} />
                  <Markdown content={message.content} />
                  <Sources citations={message.citations} />
                </article>
              ) : <article key={message.id} className="chat-message chat-user"><p className="prewrap">{message.content}</p></article>)}
              {outgoing && <article className="chat-message chat-user"><p className="prewrap">{outgoing.message}</p></article>}
              {busy && <AiProgress onStop={() => controller.current?.abort()} />}
              {outgoing?.error && (
                <>
                  <ErrorState message={outgoing.error} onRetry={() => void ask(outgoing.message)} />
                  <button type="button" className="link" onClick={() => { setDraft(outgoing.message); setOutgoing(null); }}>Edit this message</button>
                </>
              )}
            </div>
            {ticketClosed && <p className="chat-locked">Ticket {thread.draft!.ticket!.key} is {label(thread.draft!.ticket!.status).toLowerCase()}. This chat is closed. Start a new chat for a new issue.</p>}
            {ready && !consent && !ticketClosed && <ConsentNotice onAccept={accept} />}
            {!ticketClosed && <Composer value={draft} onChange={setDraft} onSend={() => void ask(draft.trim())} projects={[]} disabled={!ready || !consent || Boolean(opening)} busy={busy} placeholder="Describe your question or problem…" />}
          </section>
        </div>
      </main>
    </div>
  );
}
