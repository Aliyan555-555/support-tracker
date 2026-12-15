"use client";

import { useCallback, useEffect, useState } from "react";
import { useWorkspace } from "../context";
import { errorText, request, send } from "../lib/api";
import { label } from "../lib/format";
import type { Category, Member, Project } from "../types";
import { isAdmin } from "../lib/permissions";
import { ClientUsers } from "./client-users";
import { Dialog } from "../ui/dialog";
import { Avatar, ErrorState, useToast } from "../ui/feedback";
import { LoadingButton, LoadingForm, LoadingSelect, LoadingSubmitButton, Skeleton } from "../ui/loading";

const PROJECT_ROLES = ["MANAGER", "MEMBER", "VIEWER"];

export function ProjectAccessDialog({ project, onClose }: { project: Project; onClose: () => void }) {
  const { user, users, reload } = useWorkspace();
  const notify = useToast();
  const [data, setData] = useState<{ members: Member[]; categories: Category[] } | null>(null);
  const [error, setError] = useState("");
  const base = `/api/projects/${project.id}`;

  const load = useCallback(() => Promise.all([
    request<{ members: Member[] }>(`${base}/members`),
    request<{ categories: Category[] }>(`${base}/categories`),
  ])
    .then(([members, categories]) => { setData({ members: members.members, categories: categories.categories }); setError(""); })
    .catch((loadError) => setError(errorText(loadError))), [base]);

  useEffect(() => { void load(); }, [load]);

  const showError = (message: string) => notify(message, "error");
  async function change(path: string, method: string, body: unknown, done: string) {
    await send(`${base}/${path}`, method, body);
    notify(done);
    await Promise.all([load(), reload()]);
  }

  const available = users.filter((candidate) => candidate.active !== false && !data?.members.some((member) => member.user.id === candidate.id));

  return (
    <Dialog title="Team & categories" subtitle={project.name} onClose={onClose}>
      {error && <ErrorState message={error} onRetry={() => void load()} />}
      {!data && !error && <Skeleton rows={4} />}
      {data && (
        <>
          <section className="section">
            <h3>Members</h3>
            <p className="muted">Membership controls who sees this project and who can be assigned its tickets.</p>
            {data.members.map((member) => (
              <div className="member-row" key={member.id}>
                <Avatar name={member.user.name} />
                <strong>{member.user.name}</strong>
                <LoadingSelect label={`Project role for ${member.user.name}`} value={member.role} onError={showError} onChange={(role) => change("members", "PATCH", { userId: member.user.id, role }, "Role updated.")}>
                  {PROJECT_ROLES.map((role) => <option key={role} value={role}>{label(role)}</option>)}
                </LoadingSelect>
                {member.user.id !== user.id && <LoadingButton className="link" loadingText="Removing…" onError={showError} onAction={async () => { if (window.confirm(`Remove ${member.user.name} from this project?`)) await change("members", "DELETE", { userId: member.user.id }, "Member removed."); }}>Remove</LoadingButton>}
              </div>
            ))}
            {users.length > 0 ? (
              <LoadingForm className="form form-inline" resetOnSuccess onSubmit={(form) => change("members", "POST", Object.fromEntries(form.entries()), "Member added.")}>
                <select name="userId" required defaultValue="" aria-label="User to add"><option value="" disabled>{available.length ? "Select a person" : "Everyone is already added"}</option>{available.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name} · {label(candidate.role)}</option>)}</select>
                <select name="role" defaultValue="MEMBER" aria-label="Project role">{PROJECT_ROLES.map((role) => <option key={role} value={role}>{label(role)}</option>)}</select>
                <LoadingSubmitButton className="btn" loadingText="Adding…" disabled={!available.length}>Add</LoadingSubmitButton>
              </LoadingForm>
            ) : <p className="muted">Only an Admin can add new people.</p>}
          </section>
          {isAdmin(user) && <ClientUsers projectId={project.id} />}
          <section className="section">
            <h3>Ticket categories</h3>
            <div className="chips">
              {data.categories.map((category) => (
                <span className="chip" key={category.id}>{category.name}
                  <LoadingButton className="chip-remove" loadingText="" title={`Remove ${category.name}`} onError={showError} onAction={async () => { if (window.confirm(`Remove category ${category.name}?`)) await change("categories", "DELETE", { categoryId: category.id }, "Category removed."); }}>×</LoadingButton>
                </span>
              ))}
              {!data.categories.length && <p className="muted">No categories yet.</p>}
            </div>
            <LoadingForm className="form form-inline" resetOnSuccess onSubmit={(form) => change("categories", "POST", { name: form.get("name") }, "Category added.")}>
              <input name="name" placeholder="New category" aria-label="New category" required minLength={2} maxLength={80} />
              <LoadingSubmitButton className="btn" loadingText="Adding…">Add</LoadingSubmitButton>
            </LoadingForm>
          </section>
        </>
      )}
    </Dialog>
  );
}
