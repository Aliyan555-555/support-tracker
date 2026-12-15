"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { request, send } from "../lib/api";
import { dateTime } from "../lib/format";

export type AppNotification = { id: string; kind: string; title: string; body: string; ticketId: string | null; readAt: string | null; createdAt: string };

/** Bell with an unread count. It checks for news every half minute while the page is visible. */
export function NotificationBell({ onOpen }: { onOpen?: (notification: AppNotification) => void }) {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  const load = useCallback(() => request<{ notifications: AppNotification[]; unread: number }>("/api/notifications")
    .then((result) => { setItems(result.notifications); setUnread(result.unread); })
    .catch(() => undefined), []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => { if (document.visibilityState === "visible") void load(); }, 30_000);
    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  async function markRead(ids?: string[]) {
    await send("/api/notifications", "POST", ids ? { ids } : {}).catch(() => undefined);
    await load();
  }

  return (
    <div className="bell" ref={box}>
      <button type="button" className="icon-btn" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`} aria-expanded={open}
        onClick={() => { setOpen(!open); if (!open) void load(); }}>
        <span aria-hidden="true">🔔</span>{unread > 0 && <b className="bell-count">{unread > 99 ? "99+" : unread}</b>}
      </button>
      {open && (
        <div className="bell-panel card" role="dialog" aria-label="Notifications">
          <header><strong>Notifications</strong>{unread > 0 && <button type="button" className="link" onClick={() => void markRead()}>Mark all read</button>}</header>
          <ul>
            {items.map((item) => (
              <li key={item.id} className={item.readAt ? undefined : "bell-unread"}>
                <button type="button" onClick={() => { void markRead(item.readAt ? undefined : [item.id]); if (onOpen) { onOpen(item); setOpen(false); } }}>
                  <strong>{item.title}</strong>
                  {item.body && <span>{item.body}</span>}
                  <small>{dateTime(item.createdAt)}</small>
                </button>
              </li>
            ))}
          </ul>
          {!items.length && <p className="muted">Nothing yet. Updates about tickets appear here.</p>}
        </div>
      )}
    </div>
  );
}
