"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { findViolations } from "@/lib/ai/guards";
import { useWorkspace } from "../context";
import { errorText, request, send } from "../lib/api";
import { useAiConsent } from "../lib/consent";
import type { Citation, Trust } from "../types";
import { AiProgress, ConsentNotice, Sources, TrustBadge, Warnings } from "../ui/ai";
import { ErrorState } from "../ui/feedback";
import { Markdown } from "../ui/markdown";
import { Skeleton } from "../ui/loading";

type Stored = { id: string; role: string; content: string };
type Reply = {
  mode: "clarification" | "investigation"; summary: string; findings: string[]; nextSteps: string[]; limitations: string[];
  questions: { question: string; whyItMatters: string }[]; citations: Citation[]; trust: Trust;
};

const strings = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []);

/** Reads current and older stored replies, so no history row is ever shown as raw JSON. */
export function parseReply(content: string): Reply | null {
  try {
    const raw = JSON.parse(content) as Record<string, unknown>;
    if (!raw || typeof raw !== "object" || typeof raw.summary !== "string") return null;
    const questions = (Array.isArray(raw.questions) ? raw.questions : []).map((item) =>
      typeof item === "string" ? { question: item, whyItMatters: "" } : { question: String(item?.question ?? ""), whyItMatters: String(item?.whyItMatters ?? "") });
    return {
      mode: raw.mode === "clarification" || (!raw.mode && questions.length > 0) ? "clarification" : "investigation",
      summary: raw.summary,
      findings: strings(raw.findings),
      nextSteps: strings(raw.nextSteps),
      limitations: strings(raw.limitations),
      questions,
      citations: (Array.isArray(raw.citations) ? raw.citations : []).filter((item) => typeof item?.sourceId === "string") as Citation[],
      trust: (typeof raw.trust === "string" ? raw.trust : "") as Trust,
    };
  } catch {
    return null;
  }
}

/** Models sometimes put their own bullet or number inside an item; the list adds its own marker. */
const tidy = (item: string) => item.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim();

function List({ title, items, ordered = false }: { title: string; items: string[]; ordered?: boolean }) {
  const clean = items.map(tidy).filter(Boolean);
  if (!clean.length) return null;
  const Tag = ordered ? "ol" : "ul";
  return <section className="reply-section"><h5>{title}</h5><Tag>{clean.map((item, index) => <li key={index}><Markdown content={item} /></li>)}</Tag></section>;
}

function ReplyCard({ reply }: { reply: Reply }) {
  const text = [reply.summary, ...reply.findings, ...reply.nextSteps].join("\n");
  const violations = findViolations(text);
  return (
    <article className="reply">
      <h4>{reply.mode === "clarification" ? "More details needed" : "Investigation update"}</h4>
      <TrustBadge trust={reply.trust} />
      <Warnings warning={violations.length ? violations.map((violation) => violation.correction).join(" ") : null} content={text} />
      <div className="reply-answer"><Markdown content={reply.summary} /></div>
      {reply.questions.length > 0 && <ol className="reply-questions">{reply.questions.map((item, index) => <li key={index}><strong>{tidy(item.question)}</strong>{item.whyItMatters && <p className="muted">{item.whyItMatters}</p>}</li>)}</ol>}
      <List title="Good to know" items={reply.findings} />
      <List title="What to do next" items={reply.nextSteps} ordered />
      <List title="Keep in mind" items={reply.limitations} />
      <Sources citations={reply.citations} />
    </article>
  );
}

export function InvestigationPanel({ ticketId }: { ticketId: string }) {
  const { user } = useWorkspace();
  const [consent, accept] = useAiConsent(user.id);
  const [state, setState] = useState<{ messages: Stored[]; configured: boolean } | null>(null);
  const [loadError, setLoadError] = useState("");
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ message: string; error: string } | null>(null);
  const controller = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const url = `/api/tickets/${ticketId}/investigation`;

  const load = useCallback(() => request<{ messages: Stored[]; configured: boolean }>(url)
    .then((result) => { setState(result); setLoadError(""); })
    .catch((error) => setLoadError(errorText(error))), [url]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [state?.messages.length, pending]);

  async function ask(message: string) {
    const current = new AbortController();
    controller.current = current;
    setPending(message);
    setFailed(null);
    setDraft("");
    try {
      const result = await send<{ messages: Stored[] }>(url, "POST", { message, consent: true }, current.signal);
      setState((previous) => previous && { ...previous, messages: [...previous.messages, ...result.messages] });
    } catch (error) {
      setFailed({ message, error: current.signal.aborted ? "Stopped." : errorText(error) });
    } finally {
      setPending(null);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (draft.trim() && !pending) void ask(draft.trim());
  }

  return (
    <section className="section ai-box">
      <h3>✦ AI investigation <span className="muted">Admins only</span></h3>
      {loadError && <ErrorState message={loadError} onRetry={() => void load()} />}
      {!state && !loadError && <Skeleton rows={3} variant="text" />}
      {state && !state.configured && <div className="alert alert-warning">Set <code>AI_PROVIDER</code>, <code>AI_API_KEY</code> and <code>AI_MODEL</code> on the server to enable AI.</div>}
      {state && (
        <div className="ai-thread" aria-live="polite">
          {state.messages.map((message) => {
            const reply = message.role === "assistant" ? parseReply(message.content) : null;
            return reply ? <ReplyCard key={message.id} reply={reply} /> : <p key={message.id} className={`bubble bubble-${message.role}`}>{message.content}</p>;
          })}
          {!state.messages.length && !pending && <p className="muted">Ask about this ticket. If key details are missing, the assistant asks focused questions first.</p>}
          {pending && <><p className="bubble bubble-user">{pending}</p><AiProgress onStop={() => controller.current?.abort()} /></>}
          {failed && <><p className="bubble bubble-user">{failed.message}</p><ErrorState message={failed.error} onRetry={() => void ask(failed.message)} /></>}
          <div ref={end} />
        </div>
      )}
      {state?.configured && (!consent ? <ConsentNotice onAccept={accept} /> : (
        <form className="form" onSubmit={submit}>
          <textarea value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) submit(event); }} maxLength={12000} rows={3} placeholder="Ask or answer a question… (Enter to send, Shift+Enter for a new line)" aria-label="Message to AI investigation" />
          <button type="submit" className="btn btn-primary" disabled={!draft.trim() || pending !== null}>Send</button>
        </form>
      ))}
    </section>
  );
}
