"use client";

import { ReactNode, useState } from "react";
import { useWorkspace } from "../context";
import { isOpen, label } from "../lib/format";
import { isAdmin } from "../lib/permissions";
import { setParams, useParams } from "../lib/url-state";
import { NotificationBell } from "../notifications/notification-bell";
import { Avatar } from "../ui/feedback";
import { LoadingButton, Spinner } from "../ui/loading";

export type View = "overview" | "tickets" | "mine" | "projects" | "knowledge" | "assistant" | "team" | "chats";

const NAV: { view: View; name: string; icon: string; adminOnly?: boolean }[] = [
  { view: "overview", name: "Overview", icon: "▦" },
  { view: "tickets", name: "All tickets", icon: "▤" },
  { view: "mine", name: "My tickets", icon: "◉" },
  { view: "projects", name: "Projects", icon: "▱" },
  { view: "knowledge", name: "Knowledge base", icon: "▣" },
  { view: "assistant", name: "SupportMate AI", icon: "✦" },
  { view: "team", name: "Team & access", icon: "♙", adminOnly: true },
  { view: "chats", name: "Chat history", icon: "✉", adminOnly: true },
];

export const VIEWS = NAV.map((item) => item.view);
const CLEAR_FILTERS = { status: null, priority: null, assignee: null, project: null, q: null, ticket: null, new: null, note: null, conversation: null };

export const goTo = (view: View, extra: Record<string, string | null> = {}) =>
  setParams({ ...CLEAR_FILTERS, view: view === "overview" ? null : view, ...extra });

export function Shell({ view, onSignOut, onError, children }: { view: View; onSignOut: () => Promise<void>; onError: (message: string) => void; children: ReactNode }) {
  const { user, tickets, loading } = useWorkspace();
  const { get } = useParams();
  const [menuOpen, setMenuOpen] = useState(false);
  const open = tickets.filter(isOpen);
  const counts: Partial<Record<View, number>> = { tickets: open.length, mine: open.filter((ticket) => ticket.assignee?.id === user.id).length };

  function navigate(next: View) {
    goTo(next);
    setMenuOpen(false);
    window.scrollTo({ top: 0 });
  }

  function search(value: string) {
    const searchable = view === "tickets" || view === "mine";
    setParams({ q: value || null, ...(searchable ? {} : { view: "tickets" }) }, searchable ? "replace" : "push");
  }

  return (
    <div className="app-shell">
      <aside className={menuOpen ? "sidebar sidebar-open" : "sidebar"}>
        <div className="brand"><span className="brand-mark">ST</span><strong>Support Tracker</strong></div>
        <nav aria-label="Main navigation">
          {NAV.filter((item) => !item.adminOnly || isAdmin(user)).map((item) => (
            <button key={item.view} type="button" className={view === item.view ? "nav-item active" : "nav-item"} aria-current={view === item.view ? "page" : undefined} onClick={() => navigate(item.view)}>
              <span aria-hidden="true" className="nav-icon">{item.icon}</span>
              <span>{item.name}</span>
              {counts[item.view] !== undefined && (loading ? <Spinner /> : <b title="Open tickets">{counts[item.view]}</b>)}
            </button>
          ))}
        </nav>
        <div className="profile">
          <Avatar name={user.name} />
          <div><strong>{user.name}</strong><span>{label(user.role)}</span></div>
          <LoadingButton className="icon-btn signout" loadingText="" onAction={onSignOut} onError={onError} title="Sign out">↪</LoadingButton>
        </div>
      </aside>
      {menuOpen && <button type="button" className="scrim" aria-label="Close menu" onClick={() => setMenuOpen(false)} />}
      <main className="main">
        <div className="topbar">
          <button type="button" className="icon-btn menu-btn" aria-label="Open menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>☰</button>
          <input type="search" className="search" value={get("q")} onChange={(event) => search(event.target.value)} placeholder="Search tickets by key, title, project or person…" aria-label="Search tickets" />
          <NotificationBell onOpen={(item) => { if (item.ticketId) setParams({ ...CLEAR_FILTERS, view: "tickets", ticket: item.ticketId }); }} />
        </div>
        <div className="content">{children}</div>
      </main>
    </div>
  );
}
