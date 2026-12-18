"use client";

import { useCallback, useEffect, useState } from "react";
import { findViolations } from "@/lib/ai/guards";
import { useWorkspace } from "../context";
import { errorText, request, send } from "../lib/api";
import { date } from "../lib/format";
import { canManage } from "../lib/permissions";
import { setParams, useParams } from "../lib/url-state";
import type { Note } from "../types";
import { Dialog } from "../ui/dialog";
import { Documents } from "./documents";
import { EmptyState, ErrorState, PageHeading, useToast } from "../ui/feedback";
import { LoadingButton, LoadingForm, LoadingSubmitButton, Skeleton } from "../ui/loading";

export function KnowledgeView() {
  const { user, projects, loading } = useWorkspace();
  const { get } = useParams();
  const notify = useToast();
  const project = projects.find((item) => item.id === get("project")) ?? projects[0];
  const projectId = project?.id ?? "";
  const manager = canManage(user, project);
  const [state, setState] = useState<{ projectId: string; notes: Note[]; error: string }>({ projectId: "", notes: [], error: "" });
  const [editing, setEditing] = useState<Note | "new" | null>(null);
  const [filter, setFilter] = useState("");
  const current = editing === "new" ? null : editing;
  const highlighted = get("note");

  const load = useCallback(async () => {
    if (!projectId) return;
    try {
      const result = await request<{ notes: Note[] }>(`/api/projects/${projectId}/knowledge`);
      setState({ projectId, notes: result.notes, error: "" });
    } catch (error) {
      setState({ projectId, notes: [], error: errorText(error) });
    }
  }, [projectId]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) void load(); });
    return () => { active = false; };
  }, [load]);

  const busy = loading || (Boolean(projectId) && state.projectId !== projectId);
  const visible = state.notes
    .filter((note) => `${note.title} ${note.content}`.toLowerCase().includes(filter.toLowerCase()))
    .sort((a, b) => Number(b.id.slice(-6).toUpperCase() === highlighted) - Number(a.id.slice(-6).toUpperCase() === highlighted));

  async function patch(note: Note, body: Record<string, unknown>, done: string) {
    await send(`/api/projects/${projectId}/knowledge/${note.id}`, "PATCH", body);
    notify(done);
    await load();
  }

  async function save(form: FormData) {
    const body = { title: form.get("title"), content: form.get("content") };
    if (current) await patch(current, body, "Note saved.");
    else {
      await send(`/api/projects/${projectId}/knowledge`, "POST", body);
      notify("Note added.");
      await load();
    }
    setEditing(null);
  }

  return (
    <>
      <PageHeading title="Knowledge base" subtitle="Project notes that SupportMate may use. Verified notes carry more weight than unverified ones." actions={manager && <button type="button" className="btn btn-primary" onClick={() => setEditing("new")}>＋ Add note</button>} />
      <div className="toolbar">
        <select aria-label="Project" value={projectId} onChange={(event) => setParams({ project: event.target.value, note: null }, "replace")}>
          {projects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <input type="search" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Search notes…" aria-label="Search notes" />
        <span className="toolbar-count">{busy ? "" : `${visible.length} note${visible.length === 1 ? "" : "s"}`}</span>
      </div>
      {project && <Documents projectId={projectId} manager={manager} />}
      {state.error && <ErrorState message={state.error} onRetry={() => void load()} />}
      {busy ? <Skeleton rows={3} variant="card" /> : (
        <div className="cards">
          {visible.map((note) => {
            const wrong = findViolations(`${note.title}\n${note.content}`);
            return (
              <article className={note.id.slice(-6).toUpperCase() === highlighted ? "card note-card note-highlight" : "card note-card"} key={note.id}>
                <div className="note-badges">
                  <span className={note.status === "VERIFIED" ? "pill pill-on" : "pill pill-warn"}>{note.status === "VERIFIED" ? "Verified" : "Unverified"}</span>
                  {note.source === "AI" && <span className="pill">Added from AI chat</span>}
                  {note.clientVisible && <span className="pill">{note.status === "VERIFIED" ? "Visible to clients" : "Hidden from clients until verified"}</span>}
                </div>
                <h2>{note.title}</h2>
                {wrong.length > 0 && <div className="alert alert-error">{wrong[0].correction}</div>}
                <p className="prewrap note-content">{note.content}</p>
                <footer>
                  <span className="muted">Updated {date(note.updatedAt)}</span>
                  {manager && (
                    <span className="button-row">
                      <LoadingButton className="btn btn-small" loadingText="Saving…" onError={(message) => notify(message, "error")} onAction={() => patch(note, { status: note.status === "VERIFIED" ? "UNVERIFIED" : "VERIFIED" }, note.status === "VERIFIED" ? "Marked unverified." : "Marked verified.")}>{note.status === "VERIFIED" ? "Unverify" : "Mark verified"}</LoadingButton>
                      <LoadingButton className="link" loadingText="Saving…" onError={(message) => notify(message, "error")} onAction={() => patch(note, { clientVisible: !note.clientVisible }, note.clientVisible ? "Hidden from clients." : "Shared with the client assistant.")}>{note.clientVisible ? "Hide from clients" : "Share with clients"}</LoadingButton>
                      <button type="button" className="link" onClick={() => setEditing(note)}>Edit</button>
                      <LoadingButton className="link" loadingText="Archiving…" onError={(message) => notify(message, "error")} onAction={async () => { if (window.confirm(`Archive "${note.title}"?`)) await patch(note, { archived: true }, "Note archived."); }}>Archive</LoadingButton>
                    </span>
                  )}
                </footer>
              </article>
            );
          })}
          {!visible.length && <div className="card"><EmptyState title={filter ? "No notes match" : project ? "No notes yet" : "No projects yet"}>{filter ? "Try another word." : "Add checked project details, runbooks or fixes so SupportMate can use them."}</EmptyState></div>}
        </div>
      )}
      {editing && project && (
        <Dialog title={current ? "Edit note" : "Add knowledge note"} subtitle={project.name} onClose={() => setEditing(null)}>
          <LoadingForm onSubmit={save}>
            <label>Title<input name="title" required minLength={2} maxLength={160} defaultValue={current?.title} autoFocus /></label>
            <label>Content<textarea name="content" required minLength={5} maxLength={30000} rows={12} defaultValue={current?.content} /></label>
            <p className="muted">Do not store passwords or keys. This text can be sent to the AI provider for this project&apos;s questions.</p>
            <LoadingSubmitButton className="btn btn-primary btn-block">Save note</LoadingSubmitButton>
          </LoadingForm>
        </Dialog>
      )}
    </>
  );
}
