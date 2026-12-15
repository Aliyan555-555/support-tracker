"use client";

import { useEffect, useState } from "react";
import { request } from "../lib/api";
import type { SimilarTicket } from "../types";
import { StatusPill } from "../ui/feedback";

/** Possible duplicates, matched on the server without any AI call. */
export function SimilarTickets({ projectId, title, description, excludeId, onOpen }: {
  projectId: string; title: string; description: string; excludeId?: string; onOpen: (ticketId: string) => void;
}) {
  const query = new URLSearchParams({ projectId, title, description: description.slice(0, 800), ...(excludeId ? { excludeId } : {}) }).toString();
  const ready = Boolean(projectId) && `${title} ${description}`.trim().length >= 8;
  const [found, setFound] = useState<{ query: string; items: SimilarTicket[] }>({ query: "", items: [] });

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      request<{ similar: SimilarTicket[] }>(`/api/tickets/similar?${query}`, { signal: controller.signal })
        .then((result) => setFound({ query, items: result.similar }))
        // A suggestion that cannot be loaded must never block ticket work.
        .catch(() => {});
    }, 500);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query, ready]);

  if (!ready || !found.items.length) return null;
  return (
    <section className="similar" aria-live="polite">
      <h4>Possibly related tickets</h4>
      {found.items.map((ticket) => (
        <button key={ticket.id} type="button" onClick={() => onOpen(ticket.id)}>
          <span>{ticket.key}</span><strong>{ticket.title}</strong><StatusPill status={ticket.status} />
        </button>
      ))}
    </section>
  );
}
