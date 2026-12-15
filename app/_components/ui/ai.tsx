"use client";

import { useEffect, useState } from "react";
import { destructiveNotice } from "@/lib/ai/guards";
import type { Citation, Trust } from "../types";
import { Spinner } from "./loading";

const TRUST: Record<Exclude<Trust, "">, { text: string; hint: string }> = {
  REFERENCE: { text: "Cites checked Moodle docs", hint: "At least one quote was matched against the checked Moodle reference. Still test risky steps on staging." },
  PROJECT: { text: "Cites project records", hint: "Quotes were matched against tickets or notes of this workspace." },
  WEB: { text: "Cites moodle.org search", hint: "Based on a web search limited to Moodle sites. Open the source before relying on it." },
  UNVERIFIED: { text: "Unverified — test before use", hint: "No source supports this answer. Check the official documentation or try it on a staging site." },
};

export function TrustBadge({ trust }: { trust: Trust }) {
  if (!trust) return null;
  return <span className={`trust trust-${trust.toLowerCase()}`} title={TRUST[trust].hint}>{TRUST[trust].text}</span>;
}

export function Warnings({ warning, content }: { warning?: string | null; content: string }) {
  const destructive = destructiveNotice(content);
  return (
    <>
      {warning && <div className="alert alert-error" role="note"><strong>Do not follow this answer.</strong> {warning}</div>}
      {!warning && destructive && <div className="alert alert-warning" role="note">{destructive}</div>}
    </>
  );
}

export function Sources({ citations, onOpen }: { citations: Citation[]; onOpen?: (citation: Citation) => void }) {
  if (!citations.length) return null;
  return (
    <details className="sources">
      <summary>{citations.length} source{citations.length === 1 ? "" : "s"}</summary>
      <ul>
        {citations.map((citation) => (
          <li key={citation.sourceId}>
            {citation.url && /^https:\/\//.test(citation.url)
              ? <a href={citation.url} target="_blank" rel="noopener noreferrer">{citation.title ?? citation.sourceId} ↗</a>
              : onOpen && citation.kind
                ? <button type="button" className="link" onClick={() => onOpen(citation)}>{citation.projectName ? `${citation.projectName} · ` : ""}{citation.title ?? citation.sourceId}</button>
                : <span>{citation.title ?? citation.sourceId}</span>}
            {citation.quote && <q>{citation.quote}</q>}
            {citation.reason && <p>{citation.reason}</p>}
          </li>
        ))}
      </ul>
    </details>
  );
}

const STAGES = [
  { after: 0, text: "Gathering project records and Moodle reference…" },
  { after: 3, text: "Waiting for the AI model…" },
  { after: 12, text: "Still working. The answer is checked before it is shown…" },
  { after: 30, text: "This is slow today. You can stop and retry." },
];

export function AiProgress({ onStop }: { onStop: () => void }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const stage = [...STAGES].reverse().find((item) => seconds >= item.after) ?? STAGES[0];
  return (
    <div className="ai-progress">
      <Spinner />
      <span role="status">{stage.text}</span>
      <span aria-hidden="true">{seconds}s</span>
      <button type="button" className="btn btn-small" onClick={onStop}>Stop</button>
    </div>
  );
}

export function ConsentNotice({ onAccept }: { onAccept: () => void }) {
  return (
    <div className="consent">
      <strong>Before you use AI</strong>
      <p>Your message and the matching ticket and project records are sent to the configured AI provider. Free tiers may use that content to improve their products. Keys, passwords and email addresses are masked automatically, but do not paste confidential or personal data. Workspace Admins can read your chats.</p>
      <button type="button" className="btn btn-primary btn-small" onClick={onAccept}>I understand, enable AI</button>
    </div>
  );
}
