"use client";

import { useEffect, useMemo, useState } from "react";
import { useWorkspace } from "../context";
import { errorText, request } from "../lib/api";
import { ageInDays, isOpen } from "../lib/format";
import { isAdmin } from "../lib/permissions";
import { goTo } from "../layout/shell";
import { TicketRow } from "../tickets/ticket-row";
import { EmptyState, ErrorState, PageHeading } from "../ui/feedback";
import { Skeleton } from "../ui/loading";
import { BarChart } from "./bar-chart";

const AGE_BUCKETS = [
  { label: "0–2 days", max: 2 },
  { label: "3–7 days", max: 7 },
  { label: "8–14 days", max: 14 },
  { label: "15–30 days", max: 30 },
  { label: "Over 30 days", max: Number.POSITIVE_INFINITY },
];

function Stat({ label, value, hint, onClick }: { label: string; value: number | string; hint: string; onClick?: () => void }) {
  const body = <><span>{label}</span><strong>{value}</strong><p>{hint}</p></>;
  return onClick ? <button type="button" className="stat stat-link" onClick={onClick}>{body}</button> : <div className="stat">{body}</div>;
}

function AiUsage() {
  const [usage, setUsage] = useState<{ days: number; requests: number; inputTokens: number; outputTokens: number } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    request<NonNullable<typeof usage>>("/api/usage")
      .then((result) => { if (active) setUsage(result); })
      .catch((loadError) => { if (active) setError(errorText(loadError)); });
    return () => { active = false; };
  }, []);
  if (error) return <div className="stat"><span>AI usage</span><p>{error}</p></div>;
  if (!usage) return <div className="stat"><span>AI usage</span><Skeleton rows={2} variant="text" /></div>;
  const tokens = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(usage.inputTokens + usage.outputTokens);
  return <Stat label={`AI requests, last ${usage.days} days`} value={usage.requests} hint={`${tokens} tokens used`} />;
}

export function Overview({ loadError }: { loadError: string }) {
  const { user, projects, tickets, users, loading, reload, openTicket } = useWorkspace();
  // Fixed at mount so that ageing buckets do not shift between renders.
  const [now] = useState(() => Date.now());

  const data = useMemo(() => {
    const open = tickets.filter(isOpen);
    const ages = AGE_BUCKETS.map((bucket, index) => ({
      key: bucket.label,
      label: bucket.label,
      value: open.filter((ticket) => {
        const age = ageInDays(ticket.createdAt, now);
        return age <= bucket.max && (index === 0 || age > AGE_BUCKETS[index - 1].max);
      }).length,
    }));
    const byPerson = new Map<string, { key: string; label: string; value: number }>();
    for (const ticket of open) {
      const key = ticket.assignee?.id ?? "none";
      const entry = byPerson.get(key) ?? { key, label: ticket.assignee?.name ?? "Unassigned", value: 0 };
      entry.value++;
      byPerson.set(key, entry);
    }
    const sorted = [...byPerson.values()].sort((a, b) => b.value - a.value);
    const workload = sorted.length > 8
      ? [...sorted.slice(0, 7), { key: "", label: `${sorted.length - 7} others`, value: sorted.slice(7).reduce((sum, item) => sum + item.value, 0) }]
      : sorted;
    const urgent = open.filter((ticket) => ticket.priority === "CRITICAL" || ticket.priority === "HIGH")
      .sort((a, b) => (a.priority === b.priority ? a.createdAt.localeCompare(b.createdAt) : a.priority === "CRITICAL" ? -1 : 1));
    return { open, ages, workload, urgent };
  }, [tickets, now]);

  return (
    <>
      <PageHeading title={`Hello, ${user.name.split(" ")[0]}`} subtitle="Live view of the work across your projects." actions={<button type="button" className="btn btn-primary" onClick={() => goTo("tickets", { new: "1" })}>＋ New ticket</button>} />
      {loadError && <ErrorState message={loadError} onRetry={() => void reload()} />}
      {loading ? <><Skeleton rows={4} variant="card" /><Skeleton rows={6} /></> : (
        <>
          <section className="stats">
            <Stat label="Open tickets" value={data.open.length} hint={`${projects.length} active project${projects.length === 1 ? "" : "s"}`} onClick={() => goTo("tickets", { status: "ACTIVE" })} />
            <Stat label="Assigned to me" value={data.open.filter((ticket) => ticket.assignee?.id === user.id).length} hint="Open and waiting on you" onClick={() => goTo("mine", { status: "ACTIVE" })} />
            <Stat label="Needs information" value={data.open.filter((ticket) => ticket.status === "NEEDS_INFO").length} hint="Waiting on evidence" onClick={() => goTo("tickets", { status: "NEEDS_INFO" })} />
            <Stat label="Unassigned" value={data.open.filter((ticket) => !ticket.assignee).length} hint="Open tickets without an owner" onClick={() => goTo("tickets", { status: "ACTIVE", assignee: "none" })} />
            {isAdmin(user) && <AiUsage />}
          </section>
          <section className="grid-2">
            <article className="card">
              <h2>Age of open tickets</h2>
              <p className="muted">Days since each ticket was created</p>
              {data.open.length ? <BarChart caption="Open tickets by age" unit="ticket" data={data.ages} /> : <EmptyState title="No open tickets" />}
            </article>
            <article className="card">
              <h2>Open work by person</h2>
              <p className="muted">Select a bar to see those tickets</p>
              {data.workload.length
                ? <BarChart caption="Open tickets by assignee" unit="ticket" data={data.workload} onSelect={(key) => goTo("tickets", { status: "ACTIVE", assignee: key })} canSelect={(key) => key === "none" || key === user.id || users.some((person) => person.id === key) || tickets.some((ticket) => ticket.assignee?.id === key)} />
                : <EmptyState title="No open tickets" />}
            </article>
          </section>
          <section className="grid-2">
            <article className="card card-flush">
              <div className="card-header"><h2>Urgent open tickets</h2><span className="muted">High and critical</span></div>
              {data.urgent.slice(0, 6).map((ticket) => <TicketRow key={ticket.id} ticket={ticket} compact onOpen={() => openTicket(ticket.id)} />)}
              {!data.urgent.length && <EmptyState title="Nothing urgent right now" />}
            </article>
            <article className="card card-flush">
              <div className="card-header"><h2>Recently updated</h2><button type="button" className="link" onClick={() => goTo("tickets")}>All tickets →</button></div>
              {tickets.slice(0, 6).map((ticket) => <TicketRow key={ticket.id} ticket={ticket} compact onOpen={() => openTicket(ticket.id)} />)}
              {!tickets.length && <EmptyState title="No tickets yet" action={<button type="button" className="btn" onClick={() => goTo(projects.length ? "tickets" : "projects", projects.length ? { new: "1" } : {})}>{projects.length ? "Create the first ticket" : "Set up a project"}</button>} />}
            </article>
          </section>
        </>
      )}
    </>
  );
}
