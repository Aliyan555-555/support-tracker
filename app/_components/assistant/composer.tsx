"use client";

import { KeyboardEvent, useRef, useState } from "react";
import type { AssistantProject } from "../types";

/** Message box with @project mentions. Enter sends, Shift+Enter adds a line. */
export function Composer({ value, onChange, onSend, projects, disabled, busy, placeholder = "Ask about Moodle or your projects. Type @ to tag a project." }: {
  value: string; onChange: (value: string) => void; onSend: () => void; projects: AssistantProject[]; disabled: boolean; busy: boolean; placeholder?: string;
}) {
  const textarea = useRef<HTMLTextAreaElement>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const matches = query === null ? [] : projects.filter((project) => `${project.key} ${project.name}`.toLowerCase().includes(query.toLowerCase()));

  function track(element: HTMLTextAreaElement) {
    const match = element.value.slice(0, element.selectionStart).match(/(?:^|\s)@([\w-]*)$/);
    setQuery(match ? match[1] : null);
  }

  function insert(project: AssistantProject) {
    const element = textarea.current;
    if (!element) return;
    const before = value.slice(0, element.selectionStart).replace(/@[\w-]*$/, `@${project.key} `);
    const after = value.slice(element.selectionStart).replace(/^ /, "");
    onChange(`${before}${after}`);
    setQuery(null);
    window.requestAnimationFrame(() => {
      element.focus();
      element.setSelectionRange(before.length, before.length);
    });
  }

  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (query !== null && event.key === "Escape") {
      event.preventDefault();
      setQuery(null);
      return;
    }
    if (query !== null && matches.length) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        setActive((index) => (index + (event.key === "ArrowDown" ? 1 : matches.length - 1)) % matches.length);
        return;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        insert(matches[active] ?? matches[0]);
        return;
      }
    }
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      onSend();
    }
  }

  return (
    <form className="composer" onSubmit={(event) => { event.preventDefault(); onSend(); }}>
      <div className="composer-input">
        <textarea
          ref={textarea}
          value={value}
          rows={3}
          maxLength={12000}
          disabled={disabled}
          placeholder={placeholder}
          aria-label="Message to SupportMate"
          role="combobox"
          aria-autocomplete="list"
          aria-controls="mention-menu"
          aria-expanded={query !== null}
          aria-activedescendant={query !== null && matches.length ? `mention-${active}` : undefined}
          onChange={(event) => { onChange(event.target.value); setActive(0); track(event.target); }}
          onClick={(event) => track(event.currentTarget)}
          onKeyDown={keyDown}
          onBlur={() => setQuery(null)}
        />
        {query !== null && (
          <div className="mention-menu" id="mention-menu" role="listbox" aria-label="Projects">
            {!matches.length && <p className="muted">No project matches.</p>}
            {matches.map((project, index) => (
              <button key={project.id} id={`mention-${index}`} type="button" role="option" aria-selected={index === active} onMouseDown={(event) => event.preventDefault()} onClick={() => insert(project)}>
                <strong>@{project.key}</strong><span>{project.name}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="composer-foot">
        <span className="muted">Enter to send · Shift+Enter for a new line</span>
        <button type="submit" className="btn btn-primary" disabled={disabled || busy || !value.trim()}>Send</button>
      </div>
    </form>
  );
}
