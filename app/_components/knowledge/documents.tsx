"use client";

import { useCallback, useEffect, useState } from "react";
import { errorText, request, send } from "../lib/api";
import { date, fileSize } from "../lib/format";
import type { ProjectDocument } from "../types";
import { EmptyState, ErrorState, useToast } from "../ui/feedback";
import { LoadingButton, Skeleton, Spinner } from "../ui/loading";

const MAX_BYTES = 10 * 1024 * 1024;

export function Documents({ projectId, manager }: { projectId: string; manager: boolean }) {
  const [state, setState] = useState<{ projectId: string; documents: ProjectDocument[]; error: string }>({ projectId: "", documents: [], error: "" });
  const [uploading, setUploading] = useState("");
  const notify = useToast();
  const base = `/api/projects/${projectId}/documents`;

  const load = useCallback(async () => {
    try {
      const result = await request<{ documents: ProjectDocument[] }>(base);
      setState({ projectId, documents: result.documents, error: "" });
    } catch (error) {
      setState({ projectId, documents: [], error: errorText(error) });
    }
  }, [base, projectId]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) void load(); });
    return () => { active = false; };
  }, [load]);

  async function upload(list: FileList | null) {
    for (const file of Array.from(list ?? [])) {
      setUploading(file.name);
      try {
        if (file.size > MAX_BYTES) throw new Error("Documents must be 10 MB or smaller.");
        const body = new FormData();
        body.append("file", file);
        await request(base, { method: "POST", body });
        notify(`${file.name} added to the project context.`);
      } catch (uploadError) {
        notify(`${file.name}: ${errorText(uploadError)}`, "error");
      }
    }
    setUploading("");
    await load();
  }

  const loaded = state.projectId === projectId;
  return (
    <section className="section">
      <h2>Documents</h2>
      <p className="muted">Upload PDF or Word files. SupportMate reads their text as project context and cites them in answers. The original file is kept for download.</p>
      {state.error && <ErrorState message={state.error} onRetry={() => void load()} />}
      {!loaded && !state.error && <Skeleton rows={2} />}
      {loaded && state.documents.map((doc) => (
        <div className="file-row" key={doc.id}>
          <a href={`${base}/${doc.id}`} download={doc.fileName}>{doc.fileName}</a>
          <span className="muted">
            {fileSize(doc.size)} · {doc._count.parts} part{doc._count.parts === 1 ? "" : "s"} read · {doc.uploader.name} · {date(doc.createdAt)}
            {doc.truncated && " · only the first part of a very long file was read"}
            {doc.clientVisible && " · shared with clients"}
          </span>
          {manager && (
            <span className="button-row">
              <LoadingButton className="link" loadingText="Saving…" onError={(message) => notify(message, "error")}
                onAction={async () => { await send(`${base}/${doc.id}`, "PATCH", { clientVisible: !doc.clientVisible }); notify(doc.clientVisible ? "Hidden from clients." : "Shared with the client assistant."); await load(); }}>
                {doc.clientVisible ? "Hide from clients" : "Share with clients"}
              </LoadingButton>
              <LoadingButton className="link" loadingText="Deleting…" onError={(message) => notify(message, "error")}
                onAction={async () => {
                  if (!window.confirm(`Delete ${doc.fileName}? SupportMate will stop using it. This cannot be undone.`)) return;
                  await send(`${base}/${doc.id}`, "DELETE");
                  notify("Document deleted.");
                  await load();
                }}>Delete</LoadingButton>
            </span>
          )}
        </div>
      ))}
      {loaded && !state.documents.length && !state.error && <EmptyState title="No documents yet">{manager ? "Upload a requirements file, runbook or specification." : "A project manager can upload documents here."}</EmptyState>}
      {manager && (
        <label className="dropzone" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); if (!uploading) void upload(event.dataTransfer.files); }}>
          <input type="file" multiple accept=".pdf,.docx,.txt" disabled={Boolean(uploading)} onChange={(event) => { const input = event.currentTarget; void upload(input.files).then(() => { input.value = ""; }); }} />
          {uploading ? <span><Spinner /> Reading {uploading}…</span> : <span>Choose or drop PDF, Word (.docx) or .txt files · up to 10 MB each. Do not upload passwords or keys: the text can be sent to the AI provider.</span>}
        </label>
      )}
    </section>
  );
}
