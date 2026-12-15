"use client";

import { useCallback, useEffect, useState } from "react";
import { errorText, request, send } from "../lib/api";
import type { ClientUser } from "../types";
import { Avatar, ErrorState, useToast } from "../ui/feedback";
import { LoadingButton, LoadingForm, LoadingSubmitButton, Skeleton } from "../ui/loading";

export function ClientUsers({ projectId }: { projectId: string }) {
  const notify = useToast();
  const [clients, setClients] = useState<ClientUser[] | null>(null);
  const [error, setError] = useState("");
  const [resetting, setResetting] = useState("");
  const url = `/api/projects/${projectId}/clients`;

  const load = useCallback(() => request<{ clients: ClientUser[] }>(url)
    .then((result) => { setClients(result.clients); setError(""); })
    .catch((loadError) => setError(errorText(loadError))), [url]);

  useEffect(() => { void load(); }, [load]);

  async function create(form: FormData) {
    await send(url, "POST", Object.fromEntries(form.entries()));
    notify("Client account created.");
    await load();
  }

  async function setActive(client: ClientUser, active: boolean) {
    if (!active && !window.confirm(`Deactivate ${client.name}? They will be signed out and cannot sign in.`)) return;
    await send(url, "PATCH", { userId: client.id, active });
    notify(active ? "Client reactivated." : "Client deactivated.");
    await load();
  }

  async function resetPassword(client: ClientUser, form: FormData) {
    await send(url, "PATCH", { userId: client.id, password: form.get("password") });
    notify(`New password set for ${client.name}. Share it with them securely.`);
    setResetting("");
  }

  return (
    <section className="section">
      <h3>Client users</h3>
      <p className="muted">Clients only get a chat about this project. They cannot see tickets, the team or each other. Admins can read their chats.</p>
      {error && <ErrorState message={error} onRetry={() => void load()} />}
      {!clients && !error && <Skeleton rows={2} />}
      {clients?.map((client) => (
        <div key={client.id}>
        <div className="member-row">
          <Avatar name={client.name} />
          <div className="team-person"><strong>{client.name}</strong><span className="muted">{client.email}</span></div>
          <span className={client.active ? "pill pill-on" : "pill pill-off"}>{client.active ? "Active" : "Inactive"}</span>
          <span className="chips">
          <button type="button" className="link" aria-expanded={resetting === client.id} onClick={() => setResetting(resetting === client.id ? "" : client.id)}>{resetting === client.id ? "Cancel" : "Reset password"}</button>
          <LoadingButton className="link" loadingText="Updating…" onError={(message) => notify(message, "error")} onAction={() => setActive(client, !client.active)}>{client.active ? "Deactivate" : "Reactivate"}</LoadingButton>
          </span>
        </div>
        {resetting === client.id && (
          <LoadingForm className="form form-inline" onSubmit={(form) => resetPassword(client, form)}>
            <input name="password" type="password" placeholder="New temporary password (12+)" aria-label={`New password for ${client.name}`} required minLength={12} maxLength={128} autoComplete="new-password" autoFocus />
            <LoadingSubmitButton className="btn" loadingText="Saving…">Set password</LoadingSubmitButton>
          </LoadingForm>
        )}
        </div>
      ))}
      {clients && !clients.length && <p className="muted">No client users yet.</p>}
      <LoadingForm className="form form-inline" resetOnSuccess onSubmit={create}>
        <input name="name" placeholder="Name" aria-label="Client name" required minLength={2} maxLength={80} />
        <input name="email" type="email" placeholder="Email" aria-label="Client email" required autoComplete="off" />
        <input name="password" type="password" placeholder="Temporary password (12+)" aria-label="Temporary password" required minLength={12} maxLength={128} autoComplete="new-password" />
        <LoadingSubmitButton className="btn" loadingText="Creating…">Add client</LoadingSubmitButton>
      </LoadingForm>
    </section>
  );
}
