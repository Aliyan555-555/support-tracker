"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AssistantView } from "./_components/assistant/assistant-view";
import { AuthScreen, type SetupState } from "./_components/auth/auth-screen";
import { ChatsView } from "./_components/chats/chats-view";
import { ClientPortal } from "./_components/client/client-portal";
import { WorkspaceContext } from "./_components/context";
import { KnowledgeView } from "./_components/knowledge/knowledge-view";
import { Shell, VIEWS, type View } from "./_components/layout/shell";
import { errorText, request, send } from "./_components/lib/api";
import { isAdmin } from "./_components/lib/permissions";
import { setParams, useParams } from "./_components/lib/url-state";
import { Overview } from "./_components/overview/overview";
import { ProjectsView } from "./_components/projects/projects-view";
import { TeamView } from "./_components/team/team-view";
import { TicketDrawer } from "./_components/tickets/ticket-drawer";
import { TicketsView } from "./_components/tickets/tickets-view";
import type { Project, Ticket, User } from "./_components/types";
import { ErrorState, ToastProvider, useToast } from "./_components/ui/feedback";
import { Skeleton, Spinner } from "./_components/ui/loading";

type Data = { projects: Project[]; tickets: Ticket[]; users: User[]; loading: boolean; error: string };
const EMPTY: Data = { projects: [], tickets: [], users: [], loading: true, error: "" };

const fetchUsers = (user: User) => isAdmin(user) ? request<{ users: User[] }>("/api/users").then((result) => result.users) : Promise.resolve<User[]>([]);

async function endSession(onSignedOut: () => void) {
  await send("/api/auth/logout", "POST");
  window.history.replaceState(null, "", window.location.pathname);
  onSignedOut();
}

function SignedIn({ user, onSignedOut }: { user: User; onSignedOut: () => void }) {
  const notify = useToast();
  const { get } = useParams();
  const requested = get("view") as View;
  const view: View = VIEWS.includes(requested) && ((requested !== "team" && requested !== "chats") || isAdmin(user)) ? requested : "overview";
  const ticketId = get("ticket");
  const [data, setData] = useState<Data>(EMPTY);
  // The chat stays mounted after its first visit, so a pending answer survives a change of screen.
  const [visitedAssistant, setVisitedAssistant] = useState(false);
  if (view === "assistant" && !visitedAssistant) setVisitedAssistant(true);

  const reload = useCallback(async () => {
    try {
      const [projects, tickets] = await Promise.all([
        request<{ projects: Project[] }>("/api/projects"),
        request<{ tickets: Ticket[] }>("/api/tickets"),
      ]);
      setData((current) => ({ ...current, projects: projects.projects, tickets: tickets.tickets, loading: false, error: "" }));
    } catch (error) {
      setData((current) => ({ ...current, loading: false, error: errorText(error) }));
    }
  }, []);

  const reloadUsers = useCallback(async () => {
    try {
      const users = await fetchUsers(user);
      setData((current) => ({ ...current, users }));
    } catch (error) {
      notify(errorText(error), "error");
    }
  }, [user, notify]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      void reload();
      void reloadUsers();
    });
    return () => { active = false; };
  }, [reload, reloadUsers]);

  const openTicket = useCallback((id: string) => setParams({ ticket: id }), []);
  const value = useMemo(() => ({ user, projects: data.projects, tickets: data.tickets, users: data.users, loading: data.loading, reload, reloadUsers, openTicket }), [user, data, reload, reloadUsers, openTicket]);

  const signOut = () => endSession(onSignedOut);

  return (
    <WorkspaceContext.Provider value={value}>
      <Shell view={view} onSignOut={signOut} onError={(message) => notify(message, "error")}>
        {view === "overview" && <Overview loadError={data.error} />}
        {(view === "tickets" || view === "mine") && <TicketsView key={view} mine={view === "mine"} loadError={data.error} />}
        {view === "projects" && <ProjectsView loadError={data.error} />}
        {view === "knowledge" && (data.error ? <ErrorState message={data.error} onRetry={() => void reload()} /> : <KnowledgeView />)}
        {view === "team" && <TeamView />}
        {view === "chats" && <ChatsView />}
        {visitedAssistant && <div className="view-keep" hidden={view !== "assistant"}><AssistantView /></div>}
      </Shell>
      {ticketId && <TicketDrawer key={ticketId} ticketId={ticketId} onClose={() => setParams({ ticket: null }, "replace")} />}
    </WorkspaceContext.Provider>
  );
}

type Session = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; user: User | null; setup: SetupState | null };

export default function Workspace() {
  const [session, setSession] = useState<Session>({ status: "loading" });

  const loadSession = useCallback(async () => {
    try {
      const [current, setup] = await Promise.all([
        request<{ user: User | null }>("/api/auth/session"),
        request<SetupState>("/api/auth/setup-status"),
      ]);
      setSession({ status: "ready", user: current.user, setup });
    } catch (error) {
      setSession({ status: "error", message: errorText(error) });
    }
  }, []);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) void loadSession(); });
    return () => { active = false; };
  }, [loadSession]);

  if (session.status !== "ready") {
    return (
      <div className="auth-screen">
        <div className="auth-card">
          {session.status === "error"
            ? <ErrorState message={session.message} onRetry={() => { setSession({ status: "loading" }); void loadSession(); }} />
            : <><p className="muted"><Spinner large /> Loading Support Tracker…</p><Skeleton rows={3} variant="text" /></>}
        </div>
      </div>
    );
  }

  const signedOut = () => setSession({ status: "ready", user: null, setup: { setupRequired: false, setupAvailable: false } });

  return (
    <ToastProvider>
      {session.user?.role === "CLIENT"
        ? <ClientPortal key={session.user.id} user={session.user} onSignOut={() => endSession(signedOut)} />
        : session.user
        ? <SignedIn key={session.user.id} user={session.user} onSignedOut={signedOut} />
        : <AuthScreen setup={session.setup} onSignedIn={(user) => setSession({ status: "ready", user, setup: session.setup })} />}
    </ToastProvider>
  );
}
