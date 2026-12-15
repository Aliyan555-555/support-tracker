"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useWorkspace } from "../context";
import { goTo } from "../layout/shell";
import { errorText, request, send } from "../lib/api";
import { useAiConsent } from "../lib/consent";
import { date } from "../lib/format";
import { setParams, useParams } from "../lib/url-state";
import type { AssistantProject, ChatMessage, Citation, Conversation } from "../types";
import { AiProgress, ConsentNotice } from "../ui/ai";
import { EmptyState, ErrorState, PageHeading, useToast } from "../ui/feedback";
import { LoadingButton, Skeleton } from "../ui/loading";
import { Message } from "./chat-message";
import { Composer } from "./composer";

const SUGGESTIONS = [
  "How do I suspend a user in one course with a CSV upload?",
  "What columns does a GIFT or Aiken question import need?",
  "Which open tickets need attention first?",
  "Summarise the open tickets that need more information.",
];

type Overview = { conversations: Conversation[]; projects: AssistantProject[]; configured: boolean };
type Thread = { id: string; messages: ChatMessage[] };
/** A question that is being answered, or that failed, in the conversation it was asked in. */
type Outgoing = { chat: string; message: string; error: string | null };

export function AssistantView() {
  const { user, tickets, reload, openTicket } = useWorkspace();
  const notify = useToast();
  const { get } = useParams();
  const chat = get("chat");
  const [consent, accept] = useAiConsent(user.id);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [overviewError, setOverviewError] = useState("");
  const [thread, setThread] = useState<Thread>({ id: "", messages: [] });
  const [threadError, setThreadError] = useState<{ id: string; text: string } | null>(null);
  const [outgoing, setOutgoing] = useState<Outgoing | null>(null);
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const currentChat = useRef(chat);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => { currentChat.current = chat; }, [chat]);

  const loadOverview = useCallback(() => request<Overview>("/api/assistant/chat")
    .then((result) => {
      setOverview(result);
      setOverviewError("");
      const params = new URLSearchParams(window.location.search);
      if (!params.get("chat") && result.conversations[0]) setParams({ chat: result.conversations[0].id }, "replace");
    })
    .catch((error) => setOverviewError(errorText(error))), []);

  useEffect(() => { void loadOverview(); }, [loadOverview]);

  const loadThread = useCallback((id: string) => request<{ messages: ChatMessage[] }>(`/api/assistant/chat?conversationId=${encodeURIComponent(id)}`)
    .then((result) => {
      if (currentChat.current !== id) return;
      setThread({ id, messages: result.messages });
      setThreadError(null);
    })
    .catch((error) => setThreadError({ id, text: errorText(error) })), []);

  useEffect(() => {
    if (chat && thread.id !== chat) void loadThread(chat);
  }, [chat, thread.id, loadThread]);

  const messages = chat && thread.id === chat ? thread.messages : [];
  const loadingThread = Boolean(chat) && thread.id !== chat && threadError?.id !== chat;
  const here = outgoing && outgoing.chat === chat ? outgoing : null;
  const busy = outgoing !== null && outgoing.error === null;

  useEffect(() => {
    const element = list.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [messages.length, here, chat]);

  async function ask(message: string) {
    if (busy || !message.trim()) return;
    const origin = chat;
    const current = new AbortController();
    controller.current = current;
    setOutgoing({ chat: origin, message, error: null });
    setDraft("");
    try {
      const result = await send<{ conversation: Conversation; messages: ChatMessage[] }>("/api/assistant/chat", "POST", { message, conversationId: origin || undefined, consent: true }, current.signal);
      const id = result.conversation.id;
      setOverview((previous) => previous && {
        ...previous,
        conversations: [
          { ...result.conversation, updatedAt: new Date().toISOString(), preview: result.messages.at(-1)?.content.slice(0, 120) },
          ...previous.conversations.filter((item) => item.id !== id),
        ],
      });
      setOutgoing(null);
      if (currentChat.current === origin) {
        setThread((previous) => ({ id, messages: [...(previous.id === origin ? previous.messages : []), ...result.messages] }));
        setParams({ chat: id }, "replace");
      } else {
        notify(`SupportMate answered in "${result.conversation.title}".`);
        // That conversation will be reloaded with the new answer when it is opened.
        setThread((previous) => previous.id === id ? { id: "", messages: [] } : previous);
      }
    } catch (error) {
      setOutgoing({ chat: origin, message, error: current.signal.aborted ? "Stopped. Nothing was saved." : errorText(error) });
    }
  }

  function open(id: string) {
    setParams({ chat: id || null });
    setThreadError(null);
    setHistoryOpen(false);
    if (outgoing?.error) setOutgoing(null);
  }

  async function remove(conversation: Conversation) {
    if (!window.confirm(`Remove "${conversation.title}" from your chats? Admins can still read it. Created tickets and saved notes remain.`)) return;
    await send(`/api/assistant/chat?conversationId=${encodeURIComponent(conversation.id)}`, "DELETE");
    setOverview((previous) => previous && { ...previous, conversations: previous.conversations.filter((item) => item.id !== conversation.id) });
    if (chat === conversation.id) open("");
    notify("Conversation removed.");
  }

  const patchMessage = (id: string, patch: Partial<ChatMessage>) =>
    setThread((previous) => ({ ...previous, messages: previous.messages.map((item) => item.id === id ? { ...item, ...patch } : item) }));

  async function createTicket(message: ChatMessage) {
    const result = await send<{ ticket: { id: string; key: string } }>("/api/assistant/chat/ticket", "POST", { conversationId: chat, assistantMessageId: message.id });
    patchMessage(message.id, { createdTicket: result.ticket });
    notify(`Created ticket ${result.ticket.key}.`);
    await reload();
  }

  async function saveMemory(message: ChatMessage) {
    await send("/api/assistant/chat/memory", "POST", { conversationId: chat, assistantMessageId: message.id });
    patchMessage(message.id, { memorySaved: true });
    notify("Saved as an unverified note. A project manager can verify it.");
  }

  function openSource(citation: Citation) {
    if (citation.kind === "ticket") {
      const ticket = tickets.find((item) => item.key === citation.sourceId);
      if (ticket) openTicket(ticket.id);
      else notify(`${citation.sourceId} is not in the loaded ticket list.`, "error");
    } else if (citation.kind === "knowledge") {
      goTo("knowledge", { project: citation.projectId ?? null, note: citation.sourceId.replace(/^N-/, "") });
    } else if (citation.kind === "project") {
      goTo("projects");
    }
  }

  const conversations = overview?.conversations.filter((item) => `${item.title} ${item.preview ?? ""}`.toLowerCase().includes(search.toLowerCase())) ?? [];
  const ready = Boolean(overview?.configured && overview.projects.length);
  const title = overview?.conversations.find((item) => item.id === chat)?.title ?? "New conversation";

  return (
    <>
      <PageHeading title="SupportMate AI" subtitle="Moodle and project help. Check the label on each answer and test risky steps on staging first." actions={<button type="button" className="btn btn-primary" onClick={() => open("")}>＋ New chat</button>} />
      {overviewError && <ErrorState message={overviewError} onRetry={() => void loadOverview()} />}
      <div className="assistant">
        <aside className={historyOpen ? "card history history-open" : "card history"}>
          <button type="button" className="btn btn-small history-toggle" aria-expanded={historyOpen} onClick={() => setHistoryOpen(!historyOpen)}>Conversations ({overview?.conversations.length ?? 0})</button>
          <div className="history-body">
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search conversations…" aria-label="Search conversations" />
            {!overview && !overviewError && <Skeleton rows={4} />}
            <ul>
              {conversations.map((conversation) => (
                <li key={conversation.id} className={conversation.id === chat ? "active" : undefined}>
                  <button type="button" onClick={() => open(conversation.id)} aria-current={conversation.id === chat ? "true" : undefined}>
                    <strong>{conversation.title}</strong>
                    <span>{date(conversation.updatedAt)}</span>
                  </button>
                  <LoadingButton className="chip-remove" loadingText="" title={`Delete ${conversation.title}`} onAction={() => remove(conversation)} onError={(text) => notify(text, "error")}>×</LoadingButton>
                </li>
              ))}
            </ul>
            {overview && !conversations.length && <p className="muted">{search ? "No conversation matches." : "Your saved chats will appear here."}</p>}
          </div>
        </aside>
        <section className="card chat">
          <header className="chat-header">
            <h2>{title}</h2>
            <span className="muted">{overview ? `${overview.projects.length} project${overview.projects.length === 1 ? "" : "s"} available` : ""}</span>
          </header>
          <div className="chat-list" ref={list} aria-live="polite">
            {(loadingThread || (!overview && !overviewError)) && <Skeleton rows={4} variant="text" />}
            {threadError && threadError.id === chat && <ErrorState message={threadError.text} onRetry={() => { setThreadError(null); void loadThread(chat); }} />}
            {overview && !overview.configured && <div className="alert alert-warning">AI is not configured. Set <code>AI_PROVIDER</code>, <code>AI_API_KEY</code> and <code>AI_MODEL</code> on the server.</div>}
            {overview && !overview.projects.length && <EmptyState title="No projects available">Ask an Admin to add you to a project.</EmptyState>}
            {ready && !chat && !here && (
              <div className="suggestions">
                <p>Ask in English or Roman Urdu. Include your Moodle version when it matters.</p>
                {SUGGESTIONS.map((text) => <button key={text} type="button" onClick={() => setDraft(text)}>{text}</button>)}
              </div>
            )}
            {messages.map((message) => (
              <Message key={message.id} message={message} projects={overview?.projects ?? []} onCreateTicket={() => createTicket(message)} onSaveMemory={() => saveMemory(message)} onOpenSource={openSource} onOpenTicket={openTicket} onError={(text) => notify(text, "error")} />
            ))}
            {here && <article className="chat-message chat-user"><p className="prewrap">{here.message}</p></article>}
            {here && here.error === null && <AiProgress onStop={() => controller.current?.abort()} />}
            {here?.error && (
              <>
                <ErrorState message={here.error} onRetry={() => void ask(here.message)} />
                <button type="button" className="link" onClick={() => { setDraft(here.message); setOutgoing(null); }}>Edit this message</button>
              </>
            )}
          </div>
          {ready && !consent && <ConsentNotice onAccept={accept} />}
          <Composer value={draft} onChange={setDraft} onSend={() => void ask(draft.trim())} projects={overview?.projects ?? []} disabled={!ready || !consent} busy={busy} />
        </section>
      </div>
      <p className="attribution">Created by Aliyan Siddiqui · Full-stack developer at Meteoric Solutions · <a href="https://github.com/Aliyan555-555" target="_blank" rel="noopener noreferrer">GitHub</a></p>
    </>
  );
}
