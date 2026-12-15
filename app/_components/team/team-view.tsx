"use client";

import { useState } from "react";
import { useWorkspace } from "../context";
import { send } from "../lib/api";
import { ACCOUNT_ROLES, label } from "../lib/format";
import { isAdmin } from "../lib/permissions";
import type { User } from "../types";
import { Dialog } from "../ui/dialog";
import { Avatar, EmptyState, PageHeading, useToast } from "../ui/feedback";
import { LoadingButton, LoadingForm, LoadingSelect, LoadingSubmitButton, Skeleton } from "../ui/loading";

export function TeamView() {
  const { user, users, loading, reloadUsers } = useWorkspace();
  const notify = useToast();
  const [adding, setAdding] = useState(false);
  const superAdmin = user.role === "SUPER_ADMIN";
  const showError = (message: string) => notify(message, "error");

  if (!isAdmin(user)) return <div className="card"><EmptyState title="Admin access required">Only Admins can manage accounts.</EmptyState></div>;

  async function update(member: User, patch: { role?: string; active?: boolean }) {
    await send(`/api/users/${member.id}`, "PATCH", patch);
    notify(`${member.name} updated.`);
    await reloadUsers();
  }

  return (
    <>
      <PageHeading title="Team & access" subtitle={superAdmin ? "Manage accounts and workspace roles." : "Add accounts. Only a Super Admin can change roles or access."} actions={<button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>＋ Add member</button>} />
      {loading ? <Skeleton rows={5} /> : (
        <div className="card card-flush">
          {users.map((member) => (
            <div className="team-row" key={member.id}>
              <Avatar name={member.name} />
              <div className="team-person"><strong>{member.name}</strong><span className="muted">{member.email}</span></div>
              <LoadingSelect label={`Role for ${member.name}`} value={member.role} disabled={!superAdmin || member.id === user.id} onError={showError} onChange={(role) => update(member, { role })}>
                {["SUPER_ADMIN", ...ACCOUNT_ROLES].map((role) => <option value={role} key={role}>{label(role)}</option>)}
              </LoadingSelect>
              <span className={member.active === false ? "pill pill-off" : "pill pill-on"}>{member.active === false ? "Inactive" : "Active"}</span>
              {superAdmin && member.id !== user.id
                ? <LoadingButton className="link" loadingText="Updating…" onError={showError} onAction={async () => { if (member.active === false || window.confirm(`Deactivate ${member.name}? They will not be able to sign in.`)) await update(member, { active: member.active === false }); }}>{member.active === false ? "Reactivate" : "Deactivate"}</LoadingButton>
                : <span />}
            </div>
          ))}
          {!users.length && <EmptyState title="No accounts to show" />}
        </div>
      )}
      {adding && (
        <Dialog title="Add team member" onClose={() => setAdding(false)}>
          <LoadingForm onSubmit={async (form) => { await send("/api/users", "POST", Object.fromEntries(form.entries())); setAdding(false); notify("Account created."); await reloadUsers(); }}>
            <label>Name<input name="name" required minLength={2} maxLength={80} autoFocus /></label>
            <label>Email<input name="email" type="email" required /></label>
            <label>Temporary password<input name="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" /><small>At least 12 characters. Share it securely.</small></label>
            <label>Role<select name="role" defaultValue="DEVELOPER">{ACCOUNT_ROLES.map((role) => <option key={role} value={role}>{label(role)}</option>)}</select></label>
            <LoadingSubmitButton className="btn btn-primary btn-block" loadingText="Creating account…">Create account</LoadingSubmitButton>
          </LoadingForm>
        </Dialog>
      )}
    </>
  );
}
