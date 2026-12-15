"use client";

import { DragEvent, useState } from "react";
import { useWorkspace } from "../context";
import { errorText, send } from "../lib/api";
import { label, TICKET_STATUSES } from "../lib/format";
import { ticketAccess } from "../lib/permissions";
import type { Ticket } from "../types";
import { Avatar, PriorityTag, useToast } from "../ui/feedback";
import { Spinner } from "../ui/loading";

export function Board({ tickets, statuses = TICKET_STATUSES }: { tickets: Ticket[]; statuses?: string[] }) {
  const { user, projects, reload, openTicket } = useWorkspace();
  const notify = useToast();
  /** Status shown while a move is being saved; removed afterwards, which also rolls back a failed move. */
  const [moving, setMoving] = useState<Record<string, string>>({});
  const [over, setOver] = useState("");

  const movable = (ticket: Ticket) => ticketAccess(user, ticket, projects.find((project) => project.id === ticket.projectId)).status;

  async function move(ticket: Ticket, status: string) {
    if (ticket.status === status || moving[ticket.id]) return;
    setMoving((current) => ({ ...current, [ticket.id]: status }));
    try {
      await send(`/api/tickets/${ticket.id}`, "PATCH", { status });
      await reload();
      notify(`${ticket.key} moved to ${label(status)}.`);
    } catch (error) {
      notify(`${ticket.key} was not moved. ${errorText(error)}`, "error");
    } finally {
      setMoving((current) => Object.fromEntries(Object.entries(current).filter(([id]) => id !== ticket.id)));
    }
  }

  function drop(event: DragEvent, status: string) {
    event.preventDefault();
    setOver("");
    const ticket = tickets.find((item) => item.id === event.dataTransfer.getData("text/ticket-id"));
    if (ticket && movable(ticket)) void move(ticket, status);
  }

  return (
    <div className="board">
      {statuses.map((status) => {
        const column = tickets.filter((ticket) => (moving[ticket.id] ?? ticket.status) === status);
        return (
          <section
            key={status}
            className={over === status ? "board-column board-over" : "board-column"}
            aria-label={`${label(status)}, ${column.length} tickets`}
            onDragOver={(event) => { event.preventDefault(); setOver(status); }}
            onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(""); }}
            onDrop={(event) => drop(event, status)}
          >
            <h3>{label(status)} <span>{column.length}</span></h3>
            {column.map((ticket) => (
              <article
                key={ticket.id}
                className={movable(ticket) ? "board-card board-draggable" : "board-card"}
                draggable={movable(ticket) && !moving[ticket.id]}
                onDragStart={(event) => event.dataTransfer.setData("text/ticket-id", ticket.id)}
              >
                <button type="button" className="board-open" onClick={() => openTicket(ticket.id)}>
                  <span className="ticket-meta">{ticket.key}</span>
                  <strong>{ticket.title}</strong>
                </button>
                <div className="board-card-foot">
                  <PriorityTag priority={ticket.priority} />
                  {moving[ticket.id] && <Spinner />}
                  <Avatar name={ticket.assignee?.name} />
                </div>
                {movable(ticket) && (
                  <select aria-label={`Move ${ticket.key} to another status`} value={moving[ticket.id] ?? ticket.status} disabled={Boolean(moving[ticket.id])} onChange={(event) => void move(ticket, event.target.value)}>
                    {TICKET_STATUSES.map((option) => <option key={option} value={option}>{label(option)}</option>)}
                  </select>
                )}
              </article>
            ))}
            {!column.length && <p className="board-empty">No tickets</p>}
          </section>
        );
      })}
    </div>
  );
}
