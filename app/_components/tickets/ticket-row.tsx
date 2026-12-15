"use client";

import { date, label } from "../lib/format";
import type { Ticket } from "../types";
import { Avatar, PriorityTag, StatusPill } from "../ui/feedback";

export function TicketRow({ ticket, onOpen, compact = false }: { ticket: Ticket; onOpen: () => void; compact?: boolean }) {
  return (
    <button type="button" className={compact ? "ticket-row ticket-row-compact" : "ticket-row"} onClick={onOpen}>
      <span className="ticket-main">
        <span className="ticket-meta">{ticket.key} · {ticket.project.name}{ticket.category ? ` · ${label(ticket.category)}` : ""}</span>
        <strong>{ticket.title}</strong>
      </span>
      <StatusPill status={ticket.status} />
      <PriorityTag priority={ticket.priority} />
      <Avatar name={ticket.assignee?.name} />
      {!compact && <span className="ticket-side">{ticket._count?.comments ?? 0} updates<br />{date(ticket.updatedAt)}</span>}
    </button>
  );
}
