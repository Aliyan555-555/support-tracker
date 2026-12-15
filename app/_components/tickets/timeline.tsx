"use client";

import { dateTime, label } from "../lib/format";
import type { TicketDetails } from "../types";

function describe(action: string, details: string, nameOf: (id: string) => string) {
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(details) as Record<string, unknown>;
  } catch {
    // Older rows without readable details still show their action.
  }
  if (action === "TICKET_CREATED") return "created the ticket";
  if (action === "COMMENT_ADDED") return "added an update";
  if (action === "ATTACHMENT_ADDED") return `attached ${data.fileName ?? "a file"}`;
  if (action === "ATTACHMENT_REMOVED") return `removed ${data.fileName ?? "a file"}`;
  if (action === "TICKET_UPDATED") {
    const changes = Object.entries(data).map(([key, value]) => {
      if (key === "assigneeId") return value ? `assigned it to ${nameOf(String(value))}` : "removed the assignee";
      if (key === "status" || key === "priority") return `set ${key} to ${label(String(value))}`;
      if (key === "category") return value ? `set category to ${value}` : "cleared the category";
      return `edited the ${key}`;
    });
    return changes.join(", ") || "updated the ticket";
  }
  return label(action).toLowerCase();
}

export function Timeline({ events, nameOf }: { events: TicketDetails["events"]; nameOf: (id: string) => string }) {
  return (
    <details className="section timeline">
      <summary>Activity history ({events.length})</summary>
      <ol>
        {events.map((event) => (
          <li key={event.id}>
            <p><strong>{event.actor.name}</strong> {describe(event.action, event.details, nameOf)}</p>
            <time dateTime={event.createdAt}>{dateTime(event.createdAt)}</time>
          </li>
        ))}
      </ol>
    </details>
  );
}
