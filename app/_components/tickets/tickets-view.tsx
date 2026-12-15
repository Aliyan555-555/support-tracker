"use client";

import { useState } from "react";
import { useWorkspace } from "../context";
import { CLOSED_STATUSES, isOpen, label, PRIORITIES, TICKET_STATUSES } from "../lib/format";
import { canContribute } from "../lib/permissions";
import { setParams, useParams } from "../lib/url-state";
import { EmptyState, ErrorState, PageHeading } from "../ui/feedback";
import { Skeleton } from "../ui/loading";
import { Board } from "./board";
import { NewTicketDialog } from "./new-ticket-dialog";
import { TicketRow } from "./ticket-row";

const PAGE = 50;

export function TicketsView({ mine, loadError }: { mine: boolean; loadError: string }) {
  const { user, projects, tickets, loading, reload, openTicket } = useWorkspace();
  const { get } = useParams();
  const [limit, setLimit] = useState(PAGE);
  const filters = { q: get("q").trim().toLowerCase(), status: get("status"), priority: get("priority"), assignee: get("assignee"), project: get("project") };
  const layout = get("layout") === "board" ? "board" : "list";
  const writable = projects.filter((project) => canContribute(user, project));

  const people = new Map<string, string>();
  for (const ticket of tickets) if (ticket.assignee) people.set(ticket.assignee.id, ticket.assignee.name);

  const visible = tickets.filter((ticket) => {
    if (mine && ticket.assignee?.id !== user.id) return false;
    if (filters.project && ticket.projectId !== filters.project) return false;
    if (filters.priority && ticket.priority !== filters.priority) return false;
    if (filters.status === "ACTIVE" ? !isOpen(ticket) : filters.status && ticket.status !== filters.status) return false;
    if (!mine && filters.assignee && (filters.assignee === "none" ? ticket.assignee !== null : ticket.assignee?.id !== filters.assignee)) return false;
    return !filters.q || `${ticket.key} ${ticket.title} ${ticket.project.name} ${ticket.assignee?.name ?? ""} ${ticket.category ?? ""}`.toLowerCase().includes(filters.q);
  });
  const filtered = Boolean(filters.q || filters.status || filters.priority || filters.project || (!mine && filters.assignee));
  const columns = filters.status === "ACTIVE" ? TICKET_STATUSES.filter((status) => !CLOSED_STATUSES.includes(status))
    : filters.status ? [filters.status] : TICKET_STATUSES;

  const filter = (key: string, value: string) => {
    setLimit(PAGE);
    setParams({ [key]: value || null }, "replace");
  };

  return (
    <>
      <PageHeading
        title={mine ? "My tickets" : "Tickets"}
        subtitle={mine ? "Work assigned to you." : "Search, filter, assign and move your team's work."}
        actions={<button type="button" className="btn btn-primary" disabled={loading || !writable.length} title={writable.length ? undefined : "You need contributor access to a project"} onClick={() => setParams({ new: "1" })}>＋ New ticket</button>}
      />
      {loadError && <ErrorState message={loadError} onRetry={() => void reload()} />}
      <div className="toolbar">
        <div className="segmented" role="group" aria-label="Layout">
          <button type="button" aria-pressed={layout === "list"} onClick={() => setParams({ layout: null }, "replace")}>List</button>
          <button type="button" aria-pressed={layout === "board"} onClick={() => setParams({ layout: "board" }, "replace")}>Board</button>
        </div>
        <select aria-label="Filter by project" value={filters.project} onChange={(event) => filter("project", event.target.value)}>
          <option value="">All projects</option>
          {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
        </select>
        <select aria-label="Filter by status" value={filters.status} onChange={(event) => filter("status", event.target.value)}>
          <option value="">Any status</option>
          <option value="ACTIVE">All open</option>
          {TICKET_STATUSES.map((status) => <option key={status} value={status}>{label(status)}</option>)}
        </select>
        <select aria-label="Filter by priority" value={filters.priority} onChange={(event) => filter("priority", event.target.value)}>
          <option value="">Any priority</option>
          {PRIORITIES.map((priority) => <option key={priority} value={priority}>{label(priority)}</option>)}
        </select>
        {!mine && (
          <select aria-label="Filter by assignee" value={filters.assignee} onChange={(event) => filter("assignee", event.target.value)}>
            <option value="">Anyone</option>
            <option value="none">Unassigned</option>
            {[...people].sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => <option key={id} value={id}>{id === user.id ? `${name} (me)` : name}</option>)}
          </select>
        )}
        {filtered && <button type="button" className="link" onClick={() => setParams({ q: null, status: null, priority: null, project: null, assignee: null }, "replace")}>Clear filters</button>}
        <span className="toolbar-count" role="status">{loading ? "" : `${visible.length} ticket${visible.length === 1 ? "" : "s"}`}</span>
      </div>
      {loading ? <Skeleton rows={8} /> : !visible.length ? (
        <div className="card">
          <EmptyState title={filtered ? "No tickets match these filters" : mine ? "Nothing is assigned to you" : "No tickets yet"}>
            {filtered ? "Clear a filter or change the search." : mine ? "Tickets assigned to you will appear here." : "Create a ticket to start tracking work."}
          </EmptyState>
        </div>
      ) : layout === "board" ? <Board tickets={visible} statuses={columns} /> : (
        <div className="card card-flush">
          {visible.slice(0, limit).map((ticket) => <TicketRow key={ticket.id} ticket={ticket} onOpen={() => openTicket(ticket.id)} />)}
          {visible.length > limit && <button type="button" className="btn btn-block" onClick={() => setLimit(limit + PAGE)}>Show more ({visible.length - limit} left)</button>}
        </div>
      )}
      {get("new") === "1" && !loading && writable.length > 0 && <NewTicketDialog projects={writable} initialProject={filters.project} onClose={() => setParams({ new: null }, "replace")} />}
    </>
  );
}
