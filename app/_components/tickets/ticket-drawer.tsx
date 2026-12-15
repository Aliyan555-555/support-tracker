"use client";

import { useCallback, useEffect, useState } from "react";
import { useWorkspace } from "../context";
import { errorText, request, send } from "../lib/api";
import { dateTime, label, PRIORITIES, TICKET_STATUSES } from "../lib/format";
import { canContribute, canManage, isAdmin, ticketAccess } from "../lib/permissions";
import type { Member, TicketDetails } from "../types";
import { Dialog } from "../ui/dialog";
import { Avatar, ErrorState, useToast } from "../ui/feedback";
import { LoadingForm, LoadingSelect, LoadingSubmitButton, Skeleton } from "../ui/loading";
import { Attachments } from "./attachments";
import { InvestigationPanel } from "./investigation-panel";
import { SimilarTickets } from "./similar";
import { SmartHelp } from "./smart-help";
import { Timeline } from "./timeline";

export function TicketDrawer({ ticketId, onClose }: { ticketId: string; onClose: () => void }) {
  const { user, projects, reload, openTicket } = useWorkspace();
  const notify = useToast();
  const [data, setData] = useState<{ ticket: TicketDetails; members: Member[] } | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const { ticket } = await request<{ ticket: TicketDetails }>(`/api/tickets/${ticketId}`);
      const { members } = await request<{ members: Member[] }>(`/api/projects/${ticket.projectId}/members`);
      setData({ ticket, members });
      setError("");
    } catch (loadError) {
      setError(errorText(loadError));
    }
  }, [ticketId]);

  useEffect(() => {
    let active = true;
    // Deferred so the first state change happens after the effect, not during it.
    queueMicrotask(() => { if (active) void load(); });
    return () => { active = false; };
  }, [load]);

  const refresh = async () => { await Promise.all([load(), reload()]); };

  async function update(patch: Record<string, unknown>) {
    await send(`/api/tickets/${ticketId}`, "PATCH", patch);
    notify("Ticket updated.");
    await refresh();
  }

  if (!data) {
    return (
      <Dialog title="Ticket" onClose={onClose} drawer>
        {error ? <ErrorState message={error} onRetry={() => void load()} /> : <><Skeleton rows={3} variant="card" /><Skeleton rows={6} variant="text" /></>}
      </Dialog>
    );
  }

  const { ticket, members } = data;
  const project = projects.find((item) => item.id === ticket.projectId);
  const access = ticketAccess(user, ticket, project);
  const contributor = canContribute(user, project);
  const nameOf = (id: string) => members.find((member) => member.user.id === id)?.user.name ?? "a former member";
  const showError = (message: string) => notify(message, "error");

  return (
    <Dialog title={ticket.title} subtitle={`${ticket.project.name} · ${ticket.key}`} onClose={onClose} drawer>
      {error && <ErrorState message={error} onRetry={() => void load()} />}
      <p className="muted">Reported by {ticket.reporter?.name ?? "a team member"} on {dateTime(ticket.createdAt)}</p>
      <div className="field-row">
        <label>Status
          <LoadingSelect label="Ticket status" value={ticket.status} disabled={!access.status} onError={showError} onChange={(status) => update({ status })}>
            {TICKET_STATUSES.map((status) => <option key={status} value={status}>{label(status)}</option>)}
          </LoadingSelect>
        </label>
        <label>Priority
          <LoadingSelect label="Ticket priority" value={ticket.priority} disabled={!access.fields} onError={showError} onChange={(priority) => update({ priority })}>
            {PRIORITIES.map((priority) => <option key={priority} value={priority}>{label(priority)}</option>)}
          </LoadingSelect>
        </label>
        <label>Assignee
          <LoadingSelect label="Ticket assignee" value={ticket.assignee?.id ?? ""} disabled={!access.fields} onError={showError} onChange={(assigneeId) => update({ assigneeId: assigneeId || null })}>
            <option value="">Unassigned</option>
            {ticket.assignee && !members.some((member) => member.user.id === ticket.assignee?.id) && <option value={ticket.assignee.id}>{ticket.assignee.name}</option>}
            {members.filter((member) => member.user.active !== false || member.user.id === ticket.assignee?.id).map((member) => <option key={member.user.id} value={member.user.id}>{member.user.name}</option>)}
          </LoadingSelect>
          <span className="muted">Only project members can be assigned. Add people from Projects → Access.</span>
        </label>
        <label>Category
          <LoadingSelect label="Ticket category" value={ticket.category ?? ""} disabled={!access.fields} onError={showError} onChange={(category) => update({ category: category || null })}>
            <option value="">Uncategorized</option>
            {ticket.category && !ticket.project.categories.some((item) => item.name === ticket.category) && <option value={ticket.category}>{ticket.category}</option>}
            {ticket.project.categories.map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}
          </LoadingSelect>
        </label>
      </div>
      {!access.status && <p className="muted">You can read this ticket{contributor ? " and add updates, but not change its fields" : " but not change it"}.</p>}

      <section className="section">
        <h3>Description</h3>
        <p className="prewrap">{ticket.description}</p>
      </section>

      <SimilarTickets projectId={ticket.projectId} title={ticket.title} description={ticket.description} excludeId={ticket.id} onOpen={openTicket} />

      <section className="section">
        <h3>Team updates</h3>
        {ticket.comments.map((comment) => (
          <div className="comment" key={comment.id}>
            <Avatar name={comment.author.name} />
            <div><p><strong>{comment.author.name}</strong> <span className="muted">{dateTime(comment.createdAt)}</span></p><p className="prewrap">{comment.body}</p></div>
          </div>
        ))}
        {!ticket.comments.length && <p className="muted">No updates yet.</p>}
        {contributor && (
          <LoadingForm resetOnSuccess onSubmit={async (form) => { await send(`/api/tickets/${ticket.id}/comments`, "POST", { body: form.get("body") }); notify("Update added."); await refresh(); }}>
            <textarea name="body" placeholder="Add logs, evidence or an update…" aria-label="New update" required maxLength={10000} rows={3} />
            <LoadingSubmitButton className="btn" loadingText="Adding…">Add update</LoadingSubmitButton>
          </LoadingForm>
        )}
      </section>

      <Attachments ticketId={ticket.id} userId={user.id} canUpload={contributor} canDeleteAny={canManage(user, project)} onChanged={refresh} />
      {contributor && <SmartHelp ticketId={ticket.id} priority={ticket.priority} category={ticket.category} canApply={access.fields} onApply={update} />}
      {isAdmin(user) && <InvestigationPanel ticketId={ticket.id} />}
      <Timeline events={ticket.events} nameOf={nameOf} />
    </Dialog>
  );
}
