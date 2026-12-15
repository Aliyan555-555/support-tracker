"use client";

import { useCallback, useEffect, useState } from "react";
import { useWorkspace } from "../context";
import { errorText, request, send } from "../lib/api";
import { date, dateTime, label, PRIORITIES } from "../lib/format";
import { setParams, useParams } from "../lib/url-state";
import type { AdminChat, AdminChatDetail, ChatMessage } from "../types";
import { Sources, TrustBadge } from "../ui/ai";
import { Dialog } from "../ui/dialog";
import { EmptyState, ErrorState, PageHeading, useToast } from "../ui/feedback";
import { LoadingButton, LoadingForm, LoadingSubmitButton, Skeleton } from "../ui/loading";
import { Markdown } from "../ui/markdown";

const isClient = (chat: AdminChat) => chat.user.role === "CLIENT";

export function ChatsView() {
  const { get } = useParams();
  const [chats, setChats] = useState<AdminChat[] | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"drafts" | "all">("drafts");
  const [kind, setKind] = useState("");
  const [person, setPerson] = useState("");
  const [search, setSearch] = useState("");
  const selected = get("conversation");

  const load = useCallback(() => request<{ chats: AdminChat[] }>("/api/admin/chats")
    .then((result) => { setChats(result.chats); setError(""); })
    .catch((loadError) => setError(errorText(loadError))), []);

  useEffect(() => { void load(); }, [load]);

  const people = [...new Map((chats ?? []).map((chat) => [chat.user.id, chat.user])).values()].sort((a, b) => a.name.localeCompare(b.name));
  const pending = (chats ?? []).filter((chat) => chat.draft?.status === "PENDING");
  const visible = (tab === "drafts" ? pending : chats ?? []).filter((chat) =>
    (!kind || (kind === "client") === isClient(chat)) &&
    (!person || chat.user.id === person) &&
    `${chat.title} ${chat.draft?.title ?? ""} ${chat.user.name} ${chat.user.email} ${chat.project?.name ?? ""}`.toLowerCase().includes(search.toLowerCase()));

  return (
    <>
      <PageHeading title="Chat history" subtitle="Admin only. Every person's chats, and the draft tickets clients are waiting on." />
      <div className="toolbar">
        <div className="segmented">
          <button type="button" aria-pressed={tab === "drafts"} onClick={() => setTab("drafts")}>Draft tickets ({pending.length})</button>
          <button type="button" aria-pressed={tab === "all"} onClick={() => setTab("all")}>All chats</button>
        </div>
        <select aria-label="Type of user" value={kind} onChange={(event) => setKind(event.target.value)}>
          <option value="">Clients and team</option><option value="client">Clients</option><option value="team">Support team</option>
        </select>
        <select aria-label="Person" value={person} onChange={(event) => setPerson(event.target.value)}>
          <option value="">Everyone</option>
          {people.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search chats…" aria-label="Search chats" />
      </div>
      {error && <ErrorState message={error} onRetry={() => void load()} />}
      {!chats && !error && <Skeleton rows={5} />}
      {chats && (
        <div className="card card-flush">
          {visible.map((chat) => (
            <button type="button" className="chat-row" key={chat.id} onClick={() => setParams({ conversation: chat.id })}>
              <span className="ticket-main">
                <span className="ticket-meta">{chat.user.name} · {isClient(chat) ? "Client" : "Team"}{chat.project ? ` · ${chat.project.name}` : ""}{chat.deletedAt ? " · removed by user" : ""}</span>
                <strong>{tab === "drafts" ? chat.draft?.title : chat.title}</strong>
              </span>
              {chat.draft
                ? <span className={chat.draft.status === "PENDING" ? "pill pill-warn" : "pill"}>{chat.draft.ticket?.key ?? (chat.draft.status === "PENDING" ? "Draft" : label(chat.draft.status))}</span>
                : <span />}
              <span className="ticket-side">{date(chat.updatedAt)}</span>
            </button>
          ))}
          {!visible.length && <EmptyState title={tab === "drafts" ? "No draft tickets waiting" : "No chats found"} />}
        </div>
      )}
      {selected && <ChatDetail key={selected} id={selected} onChanged={load} onClose={() => setParams({ conversation: null }, "replace")} />}
    </>
  );
}

function ChatDetail({ id, onChanged, onClose }: { id: string; onChanged: () => Promise<void>; onClose: () => void }) {
  const { reload, openTicket } = useWorkspace();
  const notify = useToast();
  const [data, setData] = useState<{ chat: AdminChatDetail; messages: ChatMessage[] } | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => request<{ chat: AdminChatDetail; messages: ChatMessage[] }>(`/api/admin/chats/${encodeURIComponent(id)}`)
    .then((result) => { setData(result); setError(""); })
    .catch((loadError) => setError(errorText(loadError))), [id]);

  useEffect(() => { void load(); }, [load]);

  const chat = data?.chat;
  const draft = chat?.draft;
  const refresh = () => Promise.all([load(), onChanged(), reload()]);

  async function approve(form: FormData) {
    const result = await send<{ ticket: { key: string } }>(`/api/admin/drafts/${draft!.id}`, "POST", {
      action: "approve", title: form.get("title"), description: form.get("description"), priority: form.get("priority"), category: form.get("category") || null,
    });
    notify(`Created ticket ${result.ticket.key}.`);
    await refresh();
  }

  async function dismiss() {
    if (!window.confirm("Dismiss this draft? The client will see that no ticket was opened.")) return;
    await send(`/api/admin/drafts/${draft!.id}`, "POST", { action: "dismiss" });
    notify("Draft dismissed.");
    await refresh();
  }

  return (
    <Dialog drawer title={chat?.title ?? "Conversation"} subtitle={chat ? `${chat.user.name} · ${chat.user.email}${chat.project ? ` · ${chat.project.name}` : ""}` : undefined} onClose={onClose}>
      {error && <ErrorState message={error} onRetry={() => void load()} />}
      {!data && !error && <Skeleton rows={5} variant="text" />}
      {draft && draft.status === "PENDING" && (
        <section className="draft draft-review">
          <p className="eyebrow">Draft ticket — review before creating</p>
          <LoadingForm key={draft.updatedAt} onSubmit={approve}>
            <label>Title<input name="title" required minLength={3} maxLength={200} defaultValue={draft.title} /></label>
            <label>Description<textarea name="description" required maxLength={20000} rows={6} defaultValue={draft.description} /></label>
            <div className="field-row">
              <label>Priority<select name="priority" defaultValue={draft.priority}>{PRIORITIES.map((value) => <option key={value} value={value}>{label(value)}</option>)}</select></label>
              <label>Category<select name="category" defaultValue={draft.category ?? ""}><option value="">None</option>{chat?.project?.categories.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}</select></label>
            </div>
            <div className="button-row">
              <LoadingSubmitButton loadingText="Creating ticket…">Create ticket</LoadingSubmitButton>
              <LoadingButton className="btn" loadingText="Dismissing…" onAction={dismiss} onError={(text) => notify(text, "error")}>Dismiss</LoadingButton>
            </div>
          </LoadingForm>
        </section>
      )}
      {draft && draft.status !== "PENDING" && (
        <p className="muted">
          {draft.status === "DISMISSED" ? `Draft "${draft.title}" was dismissed.` : "Ticket created from this chat. "}
          {draft.ticket && <button type="button" className="link" onClick={() => { onClose(); openTicket(draft.ticket!.id); }}>Open {draft.ticket.key}</button>}
        </p>
      )}
      {data?.messages.map((message) => message.role === "assistant" ? (
        <article key={message.id} className="chat-message chat-assistant">
          <span className="muted">Assistant · {dateTime(message.createdAt)}</span>
          <TrustBadge trust={message.trust} />
          <Markdown content={message.content} />
          <Sources citations={message.citations} />
        </article>
      ) : (
        <article key={message.id} className="chat-message chat-user">
          <span className="muted">{chat?.user.name} · {dateTime(message.createdAt)}</span>
          <p className="prewrap">{message.content}</p>
        </article>
      ))}
    </Dialog>
  );
}
