"use client";

import { useEffect, useState } from "react";
import { useWorkspace } from "../context";
import { errorText, request, send } from "../lib/api";
import { label, PRIORITIES } from "../lib/format";
import { setParams } from "../lib/url-state";
import type { Category, Member, Project } from "../types";
import { Dialog } from "../ui/dialog";
import { ErrorState, useToast } from "../ui/feedback";
import { LoadingForm, LoadingSubmitButton, Spinner } from "../ui/loading";
import { SimilarTickets } from "./similar";

export function NewTicketDialog({ projects, initialProject, onClose }: { projects: Project[]; initialProject: string; onClose: () => void }) {
  const { reload, openTicket } = useWorkspace();
  const notify = useToast();
  const [projectId, setProjectId] = useState(projects.some((project) => project.id === initialProject) ? initialProject : projects[0].id);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [options, setOptions] = useState<{ projectId: string; members: Member[]; categories: Category[]; error: string }>({ projectId: "", members: [], categories: [], error: "" });
  const loading = options.projectId !== projectId;

  useEffect(() => {
    let active = true;
    Promise.all([
      request<{ members: Member[] }>(`/api/projects/${projectId}/members`),
      request<{ categories: Category[] }>(`/api/projects/${projectId}/categories`),
    ])
      .then(([members, categories]) => { if (active) setOptions({ projectId, members: members.members, categories: categories.categories, error: "" }); })
      .catch((error) => { if (active) setOptions({ projectId, members: [], categories: [], error: errorText(error) }); });
    return () => { active = false; };
  }, [projectId]);

  async function create(form: FormData) {
    const result = await send<{ ticket: { id: string; key: string } }>("/api/tickets", "POST", {
      projectId, title, description,
      priority: form.get("priority"),
      category: form.get("category") || null,
      assigneeId: form.get("assigneeId") || null,
    });
    onClose();
    notify(`Created ${result.ticket.key}.`);
    await reload();
  }

  return (
    <Dialog title="New support ticket" onClose={onClose}>
      <LoadingForm onSubmit={create}>
        <label>Project
          <select value={projectId} onChange={(event) => setProjectId(event.target.value)}>
            {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
          </select>
        </label>
        <label>Title<input value={title} onChange={(event) => setTitle(event.target.value)} required minLength={3} maxLength={200} placeholder="What is going wrong?" autoFocus /></label>
        <label>Description<textarea value={description} onChange={(event) => setDescription(event.target.value)} required maxLength={20000} rows={6} placeholder="Steps to reproduce, what you expected, error text, Moodle version…" /></label>
        <SimilarTickets projectId={projectId} title={title} description={description} onOpen={(id) => { setParams({ new: null }, "replace"); openTicket(id); }} />
        {options.error && <ErrorState message={options.error} />}
        {loading && <p className="muted"><Spinner /> Loading project options…</p>}
        <div className="field-row" key={options.projectId}>
          <label>Priority
            <select name="priority" defaultValue="MEDIUM">{PRIORITIES.map((priority) => <option key={priority} value={priority}>{label(priority)}</option>)}</select>
          </label>
          <label>Category
            <select name="category" defaultValue="" disabled={loading}><option value="">Uncategorized</option>{options.categories.map((category) => <option key={category.id} value={category.name}>{category.name}</option>)}</select>
          </label>
          <label>Assign to
            <select name="assigneeId" defaultValue="" disabled={loading}><option value="">Unassigned</option>{options.members.filter((member) => member.user.active !== false).map((member) => <option key={member.user.id} value={member.user.id}>{member.user.name}</option>)}</select>
            <span className="muted">Only project members can be assigned. Add people from Projects → Access.</span>
          </label>
        </div>
        <LoadingSubmitButton className="btn btn-primary btn-block" loadingText="Creating ticket…" disabled={loading}>Create ticket</LoadingSubmitButton>
      </LoadingForm>
    </Dialog>
  );
}
