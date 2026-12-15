"use client";

import { ComponentProps, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { formatAssistantMarkdown } from "../lib/format";

export function CopyButton({ text, label = "Copy" }: { text: () => string; label?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text());
      setState("copied");
    } catch {
      setState("failed");
    }
    window.setTimeout(() => setState("idle"), 2000);
  }
  return (
    <button type="button" className="btn btn-small copy-btn" onClick={() => void copy()}>
      {state === "copied" ? "Copied ✓" : state === "failed" ? "Select and copy manually" : label}
    </button>
  );
}

function CodeBlock({ children, ...props }: ComponentProps<"pre">) {
  const ref = useRef<HTMLPreElement>(null);
  return (
    <div className="code-block">
      <CopyButton text={() => ref.current?.textContent ?? ""} />
      <pre {...props} ref={ref}>{children}</pre>
    </div>
  );
}

// react-markdown passes `node` to each override; it is taken out so it never reaches the DOM.
/* eslint-disable @typescript-eslint/no-unused-vars */
export function Markdown({ content }: { content: string }) {
  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          pre: ({ node: _node, ...props }) => <CodeBlock {...props} />,
          a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer nofollow" />,
          // Model output must not make the browser fetch a remote address.
          img: ({ alt }) => <span>{alt}</span>,
          table: ({ node: _node, ...props }) => <div className="table-scroll"><table {...props} /></div>,
        }}
      >
        {formatAssistantMarkdown(content)}
      </ReactMarkdown>
    </div>
  );
}
