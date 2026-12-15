"use client";

import { label } from "../lib/format";
import type { AssistantProject, ChatMessage, Citation } from "../types";
import { Sources, TrustBadge, Warnings } from "../ui/ai";
import { LoadingButton } from "../ui/loading";
import { CopyButton, Markdown } from "../ui/markdown";

export function Message({ message, projects, onCreateTicket, onSaveMemory, onOpenSource, onOpenTicket, onError }: {
  message: ChatMessage; projects: AssistantProject[];
  onCreateTicket: () => Promise<void>; onSaveMemory: () => Promise<void>;
  onOpenSource: (citation: Citation) => void; onOpenTicket: (ticketId: string) => void; onError: (text: string) => void;
}) {
  if (message.role !== "assistant") return <article className="chat-message chat-user"><p className="prewrap">{message.content}</p></article>;
  const { ticketDraft, memoryDraft, createdTicket } = message;
  const canWrite = (projectId: string) => projects.some((project) => project.id === projectId && project.canContribute);
  return (
    <article className={message.warning ? "chat-message chat-assistant chat-flagged" : "chat-message chat-assistant"}>
      <TrustBadge trust={message.trust} />
      <Warnings warning={message.warning} content={message.content} />
      <Markdown content={message.content} />
      <Sources citations={message.citations} onOpen={onOpenSource} />
      {ticketDraft && (
        <section className="draft">
          <p className="eyebrow">{createdTicket ? "Ticket created" : "Ticket draft — nothing is created until you confirm"}</p>
          <h3>{ticketDraft.title}</h3>
          <p className="muted">{ticketDraft.projectName} · {label(ticketDraft.priority)} priority{ticketDraft.category ? ` · ${ticketDraft.category}` : ""}</p>
          <p className="prewrap draft-body">{ticketDraft.description}</p>
          {createdTicket
            ? <button type="button" className="btn btn-small" onClick={() => onOpenTicket(createdTicket.id)}>Open {createdTicket.key}</button>
            : canWrite(ticketDraft.projectId) && !message.warning
              ? <LoadingButton className="btn btn-primary btn-small" loadingText="Creating ticket…" onAction={onCreateTicket} onError={onError}>Create ticket</LoadingButton>
              : <p className="muted">This ticket cannot be created from here.</p>}
        </section>
      )}
      {memoryDraft && (
        <section className="draft">
          <p className="eyebrow">{message.memorySaved ? "Saved to project memory (unverified)" : "Save to project memory? Check it first"}</p>
          <h3>{memoryDraft.title}</h3>
          <p className="muted">{memoryDraft.projectName}</p>
          <p className="prewrap draft-body">{memoryDraft.content}</p>
          {!message.memorySaved && (canWrite(memoryDraft.projectId) && !message.warning
            ? <LoadingButton className="btn btn-primary btn-small" loadingText="Saving…" onAction={onSaveMemory} onError={onError}>Confirm and save</LoadingButton>
            : <p className="muted">This memory cannot be saved.</p>)}
        </section>
      )}
      <div className="chat-actions"><CopyButton text={() => message.content} label="Copy answer" /></div>
    </article>
  );
}
