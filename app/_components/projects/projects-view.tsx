"use client";

import { useState } from "react";
import { useWorkspace } from "../context";
import { send } from "../lib/api";
import { canManage, isAdmin } from "../lib/permissions";
import { goTo } from "../layout/shell";
import type { Project } from "../types";
import { Dialog } from "../ui/dialog";
import { EmptyState, ErrorState, PageHeading, useToast } from "../ui/feedback";
import { LoadingButton, LoadingForm, LoadingSubmitButton, Skeleton } from "../ui/loading";
import { ProjectAccessDialog } from "./project-access-dialog";

export function ProjectsView({ loadError }: { loadError: string }) {
  const { user, projects, loading, reload } = useWorkspace();
  const notify = useToast();
  const [editing, setEditing] = useState<Project | "new" | null>(null);
  const [managing, setManaging] = useState<Project | null>(null);
  const current = editing === "new" ? null : editing;

  async function save(form: FormData) {
    const values = {
      name: form.get("name"),
      description: form.get("description"),
      moodleVersion: form.get("moodleVersion"),
      technologyTags: String(form.get("technologyTags") ?? "").split(",").map((tag) => tag.trim()).filter(Boolean),
    };
    if (current) await send(`/api/projects/${current.id}`, "PATCH", values);
    else await send("/api/projects", "POST", { ...values, key: form.get("key") });
    setEditing(null);
    notify(current ? "Project saved." : "Project created.");
    await reload();
  }

  async function archive(project: Project) {
    if (!window.confirm(`Archive ${project.name}? Tickets and history are kept.`)) return;
    await send(`/api/projects/${project.id}`, "PATCH", { archived: true });
    notify(`${project.name} archived.`);
    await reload();
  }

  const tags = (value: string) => {
    try {
      const parsed: unknown = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.join(", ") : "";
    } catch {
      return "";
    }
  };

  return (
    <>
      <PageHeading title="Projects" subtitle="Each project keeps its own tickets, knowledge and team." actions={isAdmin(user) && <button type="button" className="btn btn-primary" onClick={() => setEditing("new")}>＋ New project</button>} />
      {loadError && <ErrorState message={loadError} onRetry={() => void reload()} />}
      {loading ? <Skeleton rows={3} variant="card" /> : (
        <div className="cards">
          {projects.map((project) => (
            <article className="card project-card" key={project.id}>
              <span className="project-key">{project.key}</span>
              <h2>{project.name}</h2>
              <p className="muted">{project.description || "No description yet."}</p>
              <p className="project-facts">
                <span>{project._count?.tickets ?? 0} tickets</span>
                <span>{project._count?.members ?? 0} members</span>
                <span>{project.moodleVersion ? `Moodle ${project.moodleVersion}` : "Moodle version not set"}</span>
              </p>
              <div className="button-row">
                <button type="button" className="btn btn-primary btn-small" onClick={() => goTo("tickets", { project: project.id })}>View tickets</button>
                <button type="button" className="btn btn-small" onClick={() => goTo("knowledge", { project: project.id })}>Knowledge</button>
                {canManage(user, project) && (
                  <>
                    <button type="button" className="btn btn-small" onClick={() => setEditing(project)}>Edit</button>
                    <button type="button" className="btn btn-small" onClick={() => setManaging(project)}>Team & categories</button>
                    <LoadingButton className="link" loadingText="Archiving…" onAction={() => archive(project)} onError={(message) => notify(message, "error")}>Archive</LoadingButton>
                  </>
                )}
              </div>
            </article>
          ))}
          {!projects.length && <div className="card"><EmptyState title="No projects yet">{isAdmin(user) ? "Create a project to start tracking support work." : "Ask an Admin to add you to a project."}</EmptyState></div>}
        </div>
      )}
      {editing && (
        <Dialog title={current ? `Edit project ${current.key}` : "Create project"} onClose={() => setEditing(null)}>
          <LoadingForm onSubmit={save}>
            <label>Project name<input name="name" required minLength={2} maxLength={100} defaultValue={current?.name} autoFocus /></label>
            {!current && <label>Project key<input name="key" required minLength={2} maxLength={10} pattern="[A-Za-z][A-Za-z0-9]{1,9}" placeholder="e.g. MOODLE" /><small>2–10 letters or digits, used in ticket numbers.</small></label>}
            <label>Description<textarea name="description" maxLength={2000} rows={3} defaultValue={current?.description} /></label>
            <label>Moodle version<input name="moodleVersion" maxLength={40} placeholder="e.g. 4.5" defaultValue={current?.moodleVersion} /><small>SupportMate uses this to give version-correct steps.</small></label>
            <label>Technology tags<input name="technologyTags" placeholder="Moodle, PHP, PostgreSQL" defaultValue={current ? tags(current.technologyTags) : ""} /><small>Comma separated.</small></label>
            <LoadingSubmitButton className="btn btn-primary btn-block">{current ? "Save project" : "Create project"}</LoadingSubmitButton>
          </LoadingForm>
        </Dialog>
      )}
      {managing && <ProjectAccessDialog project={managing} onClose={() => setManaging(null)} />}
    </>
  );
}
