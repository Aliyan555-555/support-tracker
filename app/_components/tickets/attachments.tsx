"use client";

import { useCallback, useEffect, useState } from "react";
import { ACCEPTED_EXTENSIONS, checkAttachment, MAX_ATTACHMENT_BYTES } from "@/lib/attachment-rules";
import { errorText, request, send } from "../lib/api";
import { date, fileSize } from "../lib/format";
import type { Attachment } from "../types";
import { ErrorState, useToast } from "../ui/feedback";
import { LoadingButton, Skeleton, Spinner } from "../ui/loading";

export function Attachments({ ticketId, canUpload, canDeleteAny, userId, onChanged }: {
  ticketId: string; canUpload: boolean; canDeleteAny: boolean; userId: string; onChanged: () => Promise<void>;
}) {
  const [files, setFiles] = useState<Attachment[] | null>(null);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState("");
  const notify = useToast();
  const base = `/api/tickets/${ticketId}/attachments`;

  const load = useCallback(() => request<{ attachments: Attachment[] }>(base)
    .then((result) => { setFiles(result.attachments); setError(""); })
    .catch((loadError) => setError(errorText(loadError))), [base]);

  useEffect(() => { void load(); }, [load]);

  async function upload(list: FileList | null) {
    for (const file of Array.from(list ?? [])) {
      setUploading(file.name);
      try {
        if (file.size > MAX_ATTACHMENT_BYTES) throw new Error("Files must be 10 MB or smaller.");
        const checked = checkAttachment(file.name, new Uint8Array(await file.arrayBuffer()));
        if (!checked.ok) throw new Error(checked.error);
        const body = new FormData();
        body.append("file", file);
        await request(base, { method: "POST", body });
        notify(`Uploaded ${file.name}.`);
      } catch (uploadError) {
        notify(`${file.name}: ${errorText(uploadError)}`, "error");
      }
    }
    setUploading("");
    await load();
    await onChanged();
  }

  async function remove(file: Attachment) {
    if (!window.confirm(`Delete ${file.fileName}? This cannot be undone.`)) return;
    await send(`${base}/${file.id}`, "DELETE");
    await load();
    await onChanged();
  }

  return (
    <section className="section">
      <h3>Files</h3>
      {error && <ErrorState message={error} onRetry={() => void load()} />}
      {!files && !error && <Skeleton rows={2} />}
      {files?.map((file) => (
        <div className="file-row" key={file.id}>
          <a href={`${base}/${file.id}`} download={file.fileName}>{file.fileName}</a>
          <span className="muted">{fileSize(file.size)} · {file.uploader.name} · {date(file.createdAt)}</span>
          {(canDeleteAny || file.uploader.id === userId) && <LoadingButton className="link" loadingText="Deleting…" onAction={() => remove(file)} onError={(message) => notify(message, "error")}>Delete</LoadingButton>}
        </div>
      ))}
      {files?.length === 0 && <p className="muted">No files attached.</p>}
      {canUpload && (
        <label className="dropzone" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); if (!uploading) void upload(event.dataTransfer.files); }}>
          <input type="file" multiple accept={ACCEPTED_EXTENSIONS} disabled={Boolean(uploading)} onChange={(event) => { const input = event.currentTarget; void upload(input.files).then(() => { input.value = ""; }); }} />
          {uploading ? <span><Spinner /> Uploading {uploading}…</span> : <span>Choose or drop files · up to 10 MB each. File contents are never sent to the AI.</span>}
        </label>
      )}
    </section>
  );
}
