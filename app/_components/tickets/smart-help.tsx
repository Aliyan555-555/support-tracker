"use client";

import { useRef, useState } from "react";
import { useWorkspace } from "../context";
import { errorText, send } from "../lib/api";
import { useAiConsent } from "../lib/consent";
import { label } from "../lib/format";
import { AiProgress, ConsentNotice, Warnings } from "../ui/ai";
import { ErrorState } from "../ui/feedback";
import { LoadingButton } from "../ui/loading";
import { CopyButton } from "../ui/markdown";

type Triage = { priority: string; category: string | null; reason: string };

/** Suggestions only. A change happens only when the user presses Apply; replies are never sent. */
export function SmartHelp({ ticketId, priority, category, canApply, onApply }: {
  ticketId: string; priority: string; category: string | null; canApply: boolean;
  onApply: (patch: Record<string, unknown>) => Promise<void>;
}) {
  const { user } = useWorkspace();
  const [consent, accept] = useAiConsent(user.id);
  const [busy, setBusy] = useState<"triage" | "reply" | null>(null);
  const [triage, setTriage] = useState<Triage | null>(null);
  const [reply, setReply] = useState<string | null>(null);
  const [instructions, setInstructions] = useState("");
  const [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null);

  async function ask(action: "triage" | "reply") {
    const current = new AbortController();
    controller.current = current;
    setBusy(action);
    setError("");
    try {
      const result = await send<Triage & { reply: string }>(`/api/tickets/${ticketId}/assist`, "POST", { action, instructions, consent: true }, current.signal);
      if (action === "triage") setTriage(result);
      else setReply(result.reply);
    } catch (askError) {
      if (!current.signal.aborted) setError(errorText(askError));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="section ai-box">
      <h3>✦ Smart help</h3>
      {!consent ? <ConsentNotice onAccept={accept} /> : (
        <>
          <input value={instructions} onChange={(event) => setInstructions(event.target.value)} maxLength={1000} placeholder="Optional note for the reply draft (tone, language, what to ask)" aria-label="Instructions for the reply draft" />
          <div className="button-row">
            <button type="button" className="btn" disabled={busy !== null} onClick={() => void ask("triage")}>Suggest priority and category</button>
            <button type="button" className="btn" disabled={busy !== null} onClick={() => void ask("reply")}>Draft client reply</button>
          </div>
          {busy && <AiProgress onStop={() => controller.current?.abort()} />}
          {error && <ErrorState message={error} />}
          {triage && (
            <div className="suggestion">
              <p><strong>Suggested:</strong> {label(triage.priority)} priority{triage.category ? `, category ${triage.category}` : ""}</p>
              <p className="muted">{triage.reason}</p>
              {triage.priority === priority && (!triage.category || triage.category === category)
                ? <p className="muted">This matches the current ticket.</p>
                : canApply && <LoadingButton className="btn btn-primary btn-small" loadingText="Applying…" onAction={() => onApply({ priority: triage.priority, ...(triage.category ? { category: triage.category } : {}) })}>Apply suggestion</LoadingButton>}
            </div>
          )}
          {reply !== null && (
            <div className="suggestion">
              <label>Reply draft — review and edit before you send it<textarea value={reply} onChange={(event) => setReply(event.target.value)} rows={8} /></label>
              <Warnings content={reply} />
              <CopyButton text={() => reply} label="Copy reply" />
            </div>
          )}
        </>
      )}
    </section>
  );
}
