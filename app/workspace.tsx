"use client";

import { createContext, FormEvent, KeyboardEvent, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

type User = { id: string; name: string; email: string; role: string; active?: boolean };
type Project = { id: string; name: string; key: string; description: string; technologyTags: string; archived: boolean; _count?: { tickets: number; members: number } };
type Ticket = { id: string; key: string; title: string; description: string; status: string; priority: string; projectId: string; project: { id: string; name: string; key: string }; assignee: User | null; reporter?: User; _count?: { comments: number } };
type TicketDetails = Ticket & { comments: { id: string; body: string; createdAt: string; author: User }[]; events: { id: string; action: string; details: string; createdAt: string; actor: User }[]; project: Ticket["project"] & { categories: { id: string; name: string }[] } };
type Note = { id: string; title: string; content: string; updatedAt: string };
type Category = { id: string; name: string };
type Investigation = {
  mode: "clarification" | "investigation";
  summary: string;
  findings: string[];
  questions: { question: string; whyItMatters: string }[];
  nextSteps: string[];
  limitations: string[];
  citations: { sourceId: string; reason: string }[];
};
type Message = { id: string; role: string; content: string; parsed?: Investigation; createdAt: string };
type WorkspaceCitation = { sourceId: string; reason: string; projectId: string; projectName: string; title: string; kind: "project" | "ticket" | "knowledge" };
type WorkspaceTicketDraft = { projectId: string; projectName: string; projectKey: string; title: string; description: string; priority: string; category: string | null };
type WorkspaceMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations: WorkspaceCitation[];
  ticketDraft: WorkspaceTicketDraft | null;
  createdTicket: { id: string; key: string } | null;
  createdAt: string;
};
type WorkspaceConversation = { id: string; title: string; updatedAt: string; preview?: string };
type AssistantProject = { id: string; name: string; key: string; canCreateTickets: boolean; canSaveMemory: boolean };
type Section = "Overview" | "Projects" | "All Tickets" | "My Assigned" | "Team" | "Knowledge Base" | "AI Assistant";

const sections: Section[] = ["Overview", "Projects", "All Tickets", "My Assigned", "Team", "Knowledge Base", "AI Assistant"];
const roles = ["ADMIN", "PROJECT_MANAGER", "DEVELOPER", "VIEWER"];
const ticketStatuses = ["OPEN", "IN_PROGRESS", "NEEDS_INFO", "BLOCKED", "TESTING", "RESOLVED", "CLOSED"];
const priorities = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];
const SubmitPendingContext = createContext(false);

function Spinner() {
  return <span className="button-spinner" aria-hidden="true"/>;
}

function formatInlineList(line: string) {
  const numberedMarkers = Array.from(line.matchAll(/(^|\s)(\d{1,2})\.\s+/g), (match) => ({
    number: Number(match[2]),
    separatorStart: match.index! + match[1].length,
    bodyStart: match.index! + match[0].length,
  }));
  for (let start = 0; start < numberedMarkers.length - 1; start++) {
    let end = start;
    while (
      end + 1 < numberedMarkers.length &&
      numberedMarkers[end + 1].number === numberedMarkers[end].number + 1
    ) end++;
    if (end === start) continue;

    const prefix = line.slice(0, numberedMarkers[start].separatorStart).trimEnd();
    const items = numberedMarkers.slice(start, end + 1).map((marker, index) => {
      const itemEnd = numberedMarkers[start + index + 1]?.separatorStart ?? line.length;
      return `${marker.number}. ${line.slice(marker.bodyStart, itemEnd).trim()}`;
    });
    return `${prefix}${prefix ? "\n\n" : ""}${items.join("\n")}`;
  }

  const bulletMarkers = Array.from(line.matchAll(/(^|\s)•\s+/g), (match) => ({
    separatorStart: match.index! + match[1].length,
    bodyStart: match.index! + match[0].length,
  }));
  if (bulletMarkers.length < 2) return line;

  const prefix = line.slice(0, bulletMarkers[0].separatorStart).trimEnd();
  const items = bulletMarkers.map((marker, index) => {
    const itemEnd = bulletMarkers[index + 1]?.separatorStart ?? line.length;
    return `- ${line.slice(marker.bodyStart, itemEnd).trim()}`;
  });
  return `${prefix}${prefix ? "\n\n" : ""}${items.join("\n")}`;
}

function formatAssistantMarkdown(content: string) {
  let codeFence: string | null = null;
  return content.split(/\r?\n/).map((line) => {
    const fence = /^\s*(`{3,}|~{3,})/.exec(line);
    if (fence) {
      if (!codeFence) codeFence = fence[1][0];
      else if (codeFence === fence[1][0]) codeFence = null;
      return line;
    }
    return codeFence ? line : formatInlineList(line);
  }).join("\n");
}

function LoadingSubmitButton({
  children,
  loadingText = "Saving…",
  className = "primary-button",
  disabled = false,
}: {
  children: ReactNode;
  loadingText?: string;
  className?: string;
  disabled?: boolean;
}) {
  const pending = useContext(SubmitPendingContext);
  return (
    <button className={className} type="submit" disabled={disabled || pending} aria-busy={pending}>
      {pending && <Spinner/>}
      {pending ? loadingText : children}
    </button>
  );
}

function LoadingButton({
  children,
  onAction,
  loadingText,
  className,
  disabled = false,
  title,
}: {
  children: ReactNode;
  onAction: () => void | Promise<void>;
  loadingText?: string;
  className?: string;
  disabled?: boolean;
  title?: string;
}) {
  const [pending, setPending] = useState(false);
  async function handleClick() {
    if (pending) return;
    setPending(true);
    try {
      await onAction();
    } finally {
      setPending(false);
    }
  }
  return (
    <button className={className} type="button" title={title} disabled={disabled || pending} aria-busy={pending} onClick={() => void handleClick()}>
      {pending && <Spinner/>}
      {pending ? loadingText ?? children : children}
    </button>
  );
}

function LoadingForm({
  children,
  onSubmit,
  className,
}: {
  children: ReactNode;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void | Promise<void>;
  className?: string;
}) {
  const [pending, setPending] = useState(false);
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    try {
      await onSubmit(event);
    } finally {
      setPending(false);
    }
  }
  return (
    <SubmitPendingContext.Provider value={pending}>
      <form className={className} aria-busy={pending} onSubmit={(event) => void handleSubmit(event)}>
        {children}
      </form>
    </SubmitPendingContext.Provider>
  );
}

function LoadingSelect({
  value,
  onChange,
  children,
  label,
  disabled = false,
}: {
  value: string;
  onChange: (value: string) => void | Promise<void>;
  children: ReactNode;
  label?: string;
  disabled?: boolean;
}) {
  const [pending, setPending] = useState(false);
  async function changeValue(nextValue: string) {
    setPending(true);
    try {
      await onChange(nextValue);
    } finally {
      setPending(false);
    }
  }
  return (
    <span className="loading-select">
      <select aria-label={label} value={value} disabled={disabled || pending} onChange={(event) => void changeValue(event.target.value)}>
        {children}
      </select>
      {pending && <Spinner/>}
    </span>
  );
}

function parseMessage(message: Message): Message {
  if (message.role !== "assistant") return message;
  try {
    const parsed: unknown = JSON.parse(message.content);
    if (typeof parsed === "object" && parsed !== null && "mode" in parsed) {
      return { ...message, parsed: parsed as Investigation };
    }
  } catch {
    return message;
  }
  return message;
}

function InvestigationResponse({ result }: { result: Investigation }) {
  if (result.mode === "clarification") {
    return (
      <article className="clarification-card">
        <div className="clarification-heading">
          <span className="clarification-icon">?</span>
          <div>
            <span className="clarification-eyebrow">WAITING FOR DETAILS</span>
            <h4>Before I investigate</h4>
          </div>
        </div>
        <p className="clarification-summary">{result.summary}</p>
        <ol className="clarification-questions">
          {result.questions.map((item, index) => (
            <li key={`${item.question}-${index}`}>
              <span className="question-number">{index + 1}</span>
              <div><strong>{item.question}</strong><p>{item.whyItMatters}</p></div>
            </li>
          ))}
        </ol>
        <p className="clarification-prompt">Answer here and I’ll continue from there.</p>
      </article>
    );
  }

  return (
    <article className="investigation-result">
      <div className="investigation-result-heading"><span className="investigation-check">✓</span><strong>Investigation update</strong></div>
      <p className="investigation-summary">{result.summary}</p>
      {result.findings.length > 0 && <section><h5>Findings</h5><ul>{result.findings.map((item) => <li key={item}>{item}</li>)}</ul></section>}
      {result.nextSteps.length > 0 && <section><h5>Suggested next steps</h5><ul>{result.nextSteps.map((item) => <li key={item}>{item}</li>)}</ul></section>}
      {result.limitations.length > 0 && <section className="investigation-limits"><h5>Limitations</h5><ul>{result.limitations.map((item) => <li key={item}>{item}</li>)}</ul></section>}
      {result.citations.length > 0 && <section className="investigation-citations"><h5>Project sources</h5>{result.citations.map((citation) => <p key={`${citation.sourceId}-${citation.reason}`}><b>[{citation.sourceId}]</b> {citation.reason}</p>)}</section>}
    </article>
  );
}

function WorkspaceAssistantView({
  conversations,
  projects,
  messages,
  selectedConversationId,
  configured,
  consent,
  loading,
  loadingConversationId,
  onCreateTicket,
  onNew,
  onSelect,
  onDeleteConversation,
  onSend,
  onConsentChange,
}: {
  conversations: WorkspaceConversation[];
  projects: AssistantProject[];
  messages: WorkspaceMessage[];
  selectedConversationId: string | null;
  configured: boolean;
  consent: boolean;
  loading: boolean;
  loadingConversationId: string | null;
  onCreateTicket: (messageId: string) => Promise<void>;
  onNew: () => void;
  onSelect: (id: string) => Promise<void>;
  onDeleteConversation: (id: string) => Promise<void>;
  onSend: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  onConsentChange: (consent: boolean) => void;
}) {
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [activeMentionIndex, setActiveMentionIndex] = useState(0);
  const composerTextarea = useRef<HTMLTextAreaElement | null>(null);
  const mentionProjects = mentionQuery === null
    ? []
    : projects.filter((project) => `${project.key} ${project.name}`.toLowerCase().includes(mentionQuery.toLowerCase()));

  function updateMentionQuery(value: string, cursor: number) {
    const match = value.slice(0, cursor).match(/(?:^|\s)@([\w-]*)$/);
    setMentionQuery(match ? match[1] : null);
    setActiveMentionIndex(0);
  }

  function insertProjectMention(project: AssistantProject) {
    const textarea = composerTextarea.current;
    if (!textarea) return;
    const cursor = textarea.selectionStart;
    const before = textarea.value.slice(0, cursor);
    if (!/(?:^|\s)@[\w-]*$/.test(before)) return;
    const atIndex = before.lastIndexOf("@");
    const after = textarea.value.slice(cursor);
    const separator = after && /^[,.;:!?]/.test(after) ? "" : " ";
    const mention = `@${project.key}${separator}`;
    textarea.value = `${textarea.value.slice(0, atIndex)}${mention}${after}`;
    const nextCursor = atIndex + mention.length;
    textarea.focus();
    textarea.setSelectionRange(nextCursor, nextCursor);
    setMentionQuery(null);
  }

  function handleMentionKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (mentionQuery === null) return;
    if (event.key === "Escape") {
      setMentionQuery(null);
      return;
    }
    if (mentionProjects.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveMentionIndex((index) => (index + 1) % mentionProjects.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveMentionIndex((index) => (index + mentionProjects.length - 1) % mentionProjects.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      insertProjectMention(mentionProjects[activeMentionIndex] ?? mentionProjects[0]);
    }
  }

  return (
    <>
      <section className="page-heading">
        <div>
          <p className="eyebrow">PROJECT-WIDE AI</p>
          <h1>SupportMate</h1>
          <p className="subtitle">Ask about Moodle or technology, including project issues. You can also ask SupportMate to remember a reusable fact for a specific project.</p>
          <p className="assistant-attribution">Created by Aliyan Siddiqui · Full-stack developer at Meteoric Solutions · <a href="https://github.com/Aliyan555-555" target="_blank" rel="noopener noreferrer">GitHub</a></p>
        </div>
        <button className="primary-button" type="button" onClick={onNew} disabled={loading}>＋ New chat</button>
      </section>
      <div className="assistant-layout">
        <aside className="panel assistant-history">
          <div className="assistant-panel-heading"><h2>Your conversations</h2><span>{conversations.length}</span></div>
          {loading && <p className="field-hint"><Spinner/> Loading conversations…</p>}
          {!loading && conversations.length === 0 && <p className="field-hint">Your saved chats will appear here.</p>}
          <div className="assistant-conversation-list">
            {conversations.map((conversation) => (
              <div className="assistant-conversation-entry" key={conversation.id}>
                <LoadingButton
                  className={`assistant-conversation ${selectedConversationId === conversation.id ? "active" : ""}`}
                  loadingText="Loading…"
                  disabled={loadingConversationId !== null && loadingConversationId !== conversation.id}
                  onAction={() => onSelect(conversation.id)}
                >
                  <strong>{conversation.title}</strong>
                  <span>{conversation.preview || "Open conversation"}</span>
                </LoadingButton>
                <LoadingButton
                  className="assistant-conversation-delete"
                  title={`Delete conversation ${conversation.title}`}
                  loadingText="Deleting…"
                  disabled={loadingConversationId !== null && loadingConversationId !== conversation.id}
                  onAction={() => onDeleteConversation(conversation.id)}
                >Delete</LoadingButton>
              </div>
            ))}
          </div>
        </aside>
        <section className="panel assistant-chat">
          <div className="assistant-chat-header">
            <div>
              <h2>{selectedConversationId ? conversations.find((item) => item.id === selectedConversationId)?.title ?? "Conversation" : "New conversation"}</h2>
              <p>{projects.length} accessible project{projects.length === 1 ? "" : "s"}</p>
            </div>
            {projects.length > 0 && <div className="assistant-project-chips">{projects.map((project) => <span key={project.id} title={project.key}>{project.name}</span>)}</div>}
          </div>
          <div className="assistant-message-list" aria-live="polite">
            {loading && messages.length === 0 && <p className="assistant-empty"><Spinner/> Loading SupportMate…</p>}
            {!loading && messages.length === 0 && projects.length > 0 && <p className="assistant-empty">Ask SupportMate about Moodle or technology topics. It can guide you on technical questions and use accessible project records without guessing missing facts.</p>}
            {projects.length === 0 && !loading && <p className="assistant-empty">No active projects are available to your account yet. Ask an Admin to add you to a project.</p>}
            {messages.map((message) => (
              <article className={`assistant-message ${message.role}`} key={message.id}>
                {message.role === "assistant"
                  ? <div className="assistant-markdown"><ReactMarkdown remarkPlugins={[remarkGfm]}>{formatAssistantMarkdown(message.content)}</ReactMarkdown></div>
                  : <p>{message.content}</p>}
                {message.citations.length > 0 && (
                  <div className="assistant-citations">
                    <strong>Sources</strong>
                    {message.citations.map((citation) => <span key={`${message.id}-${citation.sourceId}`} title={citation.reason}>[{citation.sourceId}] {citation.projectName} · {citation.title}</span>)}
                  </div>
                )}
                {message.ticketDraft && (
                  <section className="assistant-ticket-draft">
                    <div className="assistant-ticket-draft-heading">
                      <strong>{message.createdTicket ? "Ticket created" : "Ready-to-create ticket"}</strong>
                      <span>{message.ticketDraft.projectKey} · {message.ticketDraft.projectName}</span>
                    </div>
                    <h3>{message.ticketDraft.title}</h3>
                    <p className="assistant-ticket-meta">Priority: {message.ticketDraft.priority}{message.ticketDraft.category ? ` · Category: ${message.ticketDraft.category}` : ""}</p>
                    <p className="assistant-ticket-description">{message.ticketDraft.description}</p>
                    {message.createdTicket
                      ? <p className="assistant-ticket-created" role="status">Created ticket {message.createdTicket.key}.</p>
                      : projects.some((project) => project.id === message.ticketDraft?.projectId && project.canCreateTickets)
                        ? <LoadingButton className="primary-button assistant-create-ticket" loadingText="Creating ticket…" onAction={() => onCreateTicket(message.id)}>Create ticket</LoadingButton>
                        : <p className="assistant-ticket-created">Ticket creation is no longer available for this project.</p>}
                  </section>
                )}
              </article>
            ))}
          </div>
          <LoadingForm className="assistant-composer" onSubmit={onSend}>
            <div className="assistant-composer-input">
              <textarea
                ref={composerTextarea}
                name="message"
                placeholder="Ask about Moodle or technology; type @ to tag a project…"
                required
                maxLength={12000}
                disabled={!configured || projects.length === 0}
                role="combobox"
                aria-autocomplete="list"
                aria-controls={mentionQuery !== null ? "supportmate-project-mentions" : undefined}
                aria-expanded={mentionQuery !== null}
                aria-activedescendant={mentionQuery !== null && mentionProjects.length > 0 ? `supportmate-project-mention-${activeMentionIndex}` : undefined}
                onChange={(event) => updateMentionQuery(event.currentTarget.value, event.currentTarget.selectionStart)}
                onClick={(event) => updateMentionQuery(event.currentTarget.value, event.currentTarget.selectionStart)}
                onKeyUp={(event) => {
                  if (["ArrowDown", "ArrowUp", "Enter", "Escape"].includes(event.key)) return;
                  updateMentionQuery(event.currentTarget.value, event.currentTarget.selectionStart);
                }}
                onKeyDown={handleMentionKeyDown}
                onBlur={() => setMentionQuery(null)}
              />
              {mentionQuery !== null && (
                <div className="assistant-mention-menu" role="listbox" id="supportmate-project-mentions" aria-label="Accessible projects">
                  {mentionProjects.length === 0
                    ? <div className="assistant-mention-empty" role="status">No accessible project matches.</div>
                    : mentionProjects.map((project, index) => (
                      <button
                        key={project.id}
                        type="button"
                        role="option"
                        aria-selected={index === activeMentionIndex}
                        id={`supportmate-project-mention-${index}`}
                        className={`assistant-mention-option ${index === activeMentionIndex ? "active" : ""}`}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => insertProjectMention(project)}
                      >
                        <strong>@{project.key}</strong>
                        <span>{project.name}</span>
                      </button>
                    ))}
                </div>
              )}
            </div>
            <label className="ai-consent">
              <input type="checkbox" name="external-data-consent" checked={consent} onChange={(event) => onConsentChange(event.target.checked)} required={!consent}/>
              <span>I understand project context and my messages are sent to the configured AI provider.</span>
            </label>
            <LoadingSubmitButton className="primary-button" loadingText="Thinking…" disabled={!configured || projects.length === 0}>Send message</LoadingSubmitButton>
          </LoadingForm>
        </section>
      </div>
    </>
  );
}

function initials(name: string) {
  return name.split(/\s+/).slice(0, 2).map((part) => part[0] ?? "").join("").toUpperCase();
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { ...(init?.body ? { "content-type": "application/json" } : {}), ...init?.headers },
    credentials: "same-origin",
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error ?? `Request failed (${response.status}).`);
  return result as T;
}

function Icon({ children }: { children: string }) {
  return <span className="workspace-icon" aria-hidden="true">{children}</span>;
}

export default function Workspace() {
  const [user, setUser] = useState<User | null>(null);
  const [setupState, setSetupState] = useState<{ setupRequired: boolean; setupAvailable: boolean } | null>(null);
  const [busy, setBusy] = useState(true);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [section, setSection] = useState<Section>("Overview");
  const [projects, setProjects] = useState<Project[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [dialog, setDialog] = useState<"project" | "ticket" | "user" | "members" | "knowledge" | null>(null);
  const [selectedProject, setSelectedProject] = useState("");
  const [selectedTicket, setSelectedTicket] = useState<TicketDetails | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [members, setMembers] = useState<{ id: string; role: string; user: User }[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [aiConfigured, setAiConfigured] = useState(false);
  const [aiConsent, setAiConsent] = useState(false);
  const [loadingProjectTools, setLoadingProjectTools] = useState<string | null>(null);
  const [assistantConversations, setAssistantConversations] = useState<WorkspaceConversation[]>([]);
  const [assistantProjects, setAssistantProjects] = useState<AssistantProject[]>([]);
  const [assistantMessages, setAssistantMessages] = useState<WorkspaceMessage[]>([]);
  const [assistantConversationId, setAssistantConversationId] = useState<string | null>(null);
  const [assistantConfigured, setAssistantConfigured] = useState(false);
  const [assistantConsent, setAssistantConsent] = useState(false);
  const [assistantLoaded, setAssistantLoaded] = useState(false);
  const [assistantLoading, setAssistantLoading] = useState(false);
  const [assistantLoadingConversationId, setAssistantLoadingConversationId] = useState<string | null>(null);
  const [loginMode, setLoginMode] = useState<"login" | "setup">("login");
  const [editingProject, setEditingProject] = useState<Project | null>(null);

  const reload = useCallback(async () => {
    setError("");
    const [projectResult, ticketResult] = await Promise.all([
      request<{ projects: Project[] }>("/api/projects"),
      request<{ tickets: Ticket[] }>("/api/tickets"),
    ]);
    setProjects(projectResult.projects);
    setTickets(ticketResult.tickets);
    return { projects: projectResult.projects, tickets: ticketResult.tickets };
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      request<{ user: User | null }>("/api/auth/session"),
      request<{ setupRequired: boolean; setupAvailable: boolean }>("/api/auth/setup-status"),
    ]).then(async ([session, setup]) => {
      if (!active) return;
      setSetupState(setup);
      setUser(session.user);
      if (session.user) {
        try {
          const [data, team] = await Promise.all([
            Promise.all([request<{ projects: Project[] }>("/api/projects"), request<{ tickets: Ticket[] }>("/api/tickets")]),
            request<{ users: User[] }>("/api/users").catch(() => ({ users: [] })),
          ]);
          if (active) {
            setProjects(data[0].projects);
            setTickets(data[1].tickets);
            setUsers(team.users);
          }
        } catch (loadError) {
          if (active) setError(loadError instanceof Error ? loadError.message : "Could not load workspace.");
        }
      } else if (setup.setupRequired) {
        setLoginMode("setup");
      }
    }).catch((loadError: unknown) => {
      if (active) setError(loadError instanceof Error ? loadError.message : "Could not connect to the application.");
    }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, []);

  const activeProject = projects.find((project) => project.id === selectedProject) ?? projects[0];

  const visibleTickets = useMemo(() => {
    return tickets.filter((ticket) => {
      const matchesSearch = `${ticket.key} ${ticket.title} ${ticket.project.name} ${ticket.assignee?.name ?? ""}`.toLowerCase().includes(search.toLowerCase());
      const matchesSection = section !== "My Assigned" || ticket.assignee?.id === user?.id;
      return matchesSearch && matchesSection;
    });
  }, [tickets, search, section, user]);

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    setError("");
    setAuthSubmitting(true);
    const form = new FormData(event.currentTarget);
    try {
      const body = loginMode === "setup"
        ? { name: form.get("name"), email: form.get("email"), password: form.get("password"), token: form.get("token") }
        : { email: form.get("email"), password: form.get("password") };
      const result = await request<{ user: User }>(loginMode === "setup" ? "/api/auth/setup" : "/api/auth/login", { method: "POST", body: JSON.stringify(body) });
      setUser(result.user);
      setAuthSubmitting(false);
      const [projectResult, ticketResult] = await Promise.all([request<{ projects: Project[] }>("/api/projects"), request<{ tickets: Ticket[] }>("/api/tickets")]);
      setProjects(projectResult.projects);
      setTickets(ticketResult.tickets);
      setUsers(await request<{ users: User[] }>("/api/users").then((response) => response.users).catch(() => []));
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Sign-in failed.");
      setAuthSubmitting(false);
    }
  }

  async function signOut() {
    try {
      await request("/api/auth/logout", { method: "POST" });
      setUser(null);
      setTickets([]);
      setProjects([]);
      setLoginMode("login");
    } catch (logoutError) {
      setError(logoutError instanceof Error ? logoutError.message : "Could not sign out.");
    }
  }

  async function runForm(event: FormEvent<HTMLFormElement>, endpoint: string, method: string, onSuccess: () => void) {
    const form = new FormData(event.currentTarget);
    const values: Record<string, FormDataEntryValue | string[]> = Object.fromEntries(form.entries());
    if (typeof values.technologyTags === "string") {
      values.technologyTags = values.technologyTags.split(",").map((tag) => tag.trim()).filter(Boolean);
    }
    setError("");
    try {
      await request(endpoint, { method, body: JSON.stringify(values) });
      onSuccess();
      await reload();
      setNotice("Changes saved.");
      window.setTimeout(() => setNotice(""), 2500);
    } catch (formError) {
      setError(formError instanceof Error ? formError.message : "Could not save changes.");
    }
  }

  async function openTicket(ticket: Ticket) {
    setError("");
    try {
      const result = await request<{ ticket: TicketDetails }>(`/api/tickets/${ticket.id}`);
      setSelectedTicket(result.ticket);
      void loadProjectTools(result.ticket.projectId);
      if (user && ["ADMIN", "SUPER_ADMIN"].includes(user.role)) {
        const ai = await request<{ messages: Message[]; configured: boolean }>(`/api/tickets/${ticket.id}/investigation`);
        setAiConfigured(ai.configured);
        setMessages(ai.messages.map(parseMessage));
      } else {
        setAiConfigured(false);
        setMessages([]);
      }
    } catch (ticketError) {
      setError(ticketError instanceof Error ? ticketError.message : "Could not load ticket.");
    }
  }

  async function updateTicket(patch: Record<string, unknown>) {
    if (!selectedTicket) return;
    try {
      const result = await request<{ ticket: TicketDetails }>(`/api/tickets/${selectedTicket.id}`, { method: "PATCH", body: JSON.stringify(patch) });
      setSelectedTicket({ ...selectedTicket, ...result.ticket });
      await reload();
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Could not update ticket.");
    }
  }

  async function postComment(event: FormEvent<HTMLFormElement>) {
    if (!selectedTicket) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      await request(`/api/tickets/${selectedTicket.id}/comments`, { method: "POST", body: JSON.stringify({ body: form.get("body") }) });
      formElement.reset();
      await openTicket(selectedTicket);
      await reload();
    } catch (commentError) {
      setError(commentError instanceof Error ? commentError.message : "Could not add comment.");
    }
  }

  async function loadProjectTools(projectId: string) {
    setLoadingProjectTools(projectId);
    setSelectedProject(projectId);
    try {
      const [memberResult, noteResult] = await Promise.all([
        request<{ members: typeof members }>(`/api/projects/${projectId}/members`),
        request<{ notes: Note[] }>(`/api/projects/${projectId}/knowledge`),
      ]);
      const categoryResult = await request<{ categories: Category[] }>(`/api/projects/${projectId}/categories`);
      setMembers(memberResult.members);
      setNotes(noteResult.notes);
      setCategories(categoryResult.categories);
    } catch (toolError) {
      setError(toolError instanceof Error ? toolError.message : "Could not load project.");
    } finally {
      setLoadingProjectTools((current) => current === projectId ? null : current);
    }
  }

  async function openInvestigation() {
    if (!selectedTicket) return;
    try {
      const result = await request<{ messages: Message[]; configured: boolean }>(`/api/tickets/${selectedTicket.id}/investigation`);
      setMessages(result.messages.map(parseMessage));
      setAiConfigured(result.configured);
      setDialog(null);
      const panel = document.getElementById("investigation-panel");
      panel?.scrollIntoView({ behavior: "smooth" });
    } catch (aiError) {
      setError(aiError instanceof Error ? aiError.message : "Could not open AI workspace.");
    }
  }

  async function sendInvestigation(event: FormEvent<HTMLFormElement>) {
    if (!selectedTicket) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const message = String(form.get("message") ?? "");
    try {
      const consent = aiConsent || form.get("external-data-consent") === "on";
      const result = await request<{ messages: Message[] }>(`/api/tickets/${selectedTicket.id}/investigation`, { method: "POST", body: JSON.stringify({ message, consent }) });
      setMessages((old) => [...old, ...result.messages.map(parseMessage)]);
      setAiConsent(consent);
      const textarea = formElement.elements.namedItem("message");
      if (textarea instanceof HTMLTextAreaElement) textarea.value = "";
    } catch (aiError) {
      setError(aiError instanceof Error ? aiError.message : "Investigation request failed.");
    }
  }

  async function loadWorkspaceAssistant() {
    if (assistantLoaded || assistantLoading) return;
    setAssistantLoading(true);
    try {
      const result = await request<{
        conversations: WorkspaceConversation[];
        projects: AssistantProject[];
        configured: boolean;
      }>("/api/assistant/chat");
      setAssistantConversations(result.conversations);
      setAssistantProjects(result.projects);
      setAssistantConfigured(result.configured);
      setAssistantLoaded(true);
      const mostRecent = result.conversations[0];
      if (mostRecent) await openWorkspaceConversation(mostRecent.id);
    } catch (assistantError) {
      setError(assistantError instanceof Error ? assistantError.message : "Could not load the project assistant.");
    } finally {
      setAssistantLoading(false);
    }
  }

  async function openWorkspaceConversation(conversationId: string) {
    setAssistantLoadingConversationId(conversationId);
    try {
      const result = await request<{ conversation: WorkspaceConversation; messages: WorkspaceMessage[] }>(
        `/api/assistant/chat?conversationId=${encodeURIComponent(conversationId)}`,
      );
      setAssistantConversationId(result.conversation.id);
      setAssistantMessages(result.messages);
    } catch (assistantError) {
      setError(assistantError instanceof Error ? assistantError.message : "Could not load this conversation.");
    } finally {
      setAssistantLoadingConversationId(null);
    }
  }

  function startWorkspaceConversation() {
    setAssistantConversationId(null);
    setAssistantMessages([]);
  }

  async function sendWorkspaceMessage(event: FormEvent<HTMLFormElement>) {
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const message = String(form.get("message") ?? "");
    setError("");
    try {
      const result = await request<{
        conversation: WorkspaceConversation;
        messages: WorkspaceMessage[];
      }>("/api/assistant/chat", {
        method: "POST",
        body: JSON.stringify({
          message,
          conversationId: assistantConversationId ?? undefined,
          consent: assistantConsent || form.get("external-data-consent") === "on",
        }),
      });
      setAssistantConversationId(result.conversation.id);
      setAssistantMessages((current) => [...current, ...result.messages]);
      setAssistantConsent(true);
      setAssistantConversations((current) => [
        { ...result.conversation, preview: result.messages[result.messages.length - 1]?.content ?? "" },
        ...current.filter((conversation) => conversation.id !== result.conversation.id),
      ]);
      const textarea = formElement.elements.namedItem("message");
      if (textarea instanceof HTMLTextAreaElement) textarea.value = "";
    } catch (assistantError) {
      setError(assistantError instanceof Error ? assistantError.message : "Your message could not be sent.");
    }
  }

  async function deleteWorkspaceConversation(conversationId: string) {
    const conversation = assistantConversations.find((item) => item.id === conversationId);
    if (!conversation || !window.confirm(`Delete "${conversation.title}" and its chat history? Created tickets and project memories will remain.`)) return;
    setError("");
    setAssistantLoadingConversationId(conversationId);
    try {
      await request(`/api/assistant/chat?conversationId=${encodeURIComponent(conversationId)}`, { method: "DELETE" });
      setAssistantConversations((current) => current.filter((item) => item.id !== conversationId));
      if (assistantConversationId === conversationId) {
        setAssistantConversationId(null);
        setAssistantMessages([]);
      }
    } catch (assistantError) {
      setError(assistantError instanceof Error ? assistantError.message : "Could not delete this conversation.");
    } finally {
      setAssistantLoadingConversationId(null);
    }
  }

  async function createWorkspaceAssistantTicket(assistantMessageId: string) {
    if (!assistantConversationId) {
      setError("Start a conversation before creating this ticket.");
      return;
    }
    setError("");
    setNotice("");
    let ticket: { id: string; key: string };
    try {
      const result = await request<{ ticket: { id: string; key: string } }>("/api/assistant/chat/ticket", {
        method: "POST",
        body: JSON.stringify({ conversationId: assistantConversationId, assistantMessageId }),
      });
      ticket = result.ticket;
      setAssistantMessages((current) => current.map((message) =>
        message.id === assistantMessageId ? { ...message, createdTicket: ticket } : message,
      ));
      setNotice(`Created ticket ${ticket.key}.`);
      window.setTimeout(() => setNotice(""), 2500);
    } catch (ticketError) {
      setError(ticketError instanceof Error ? ticketError.message : "Could not create the ticket.");
      return;
    }
    try {
      await reload();
    } catch {
      setError(`Ticket ${ticket.key} was created, but workspace data could not be refreshed.`);
    }
  }

  if (busy && !user) return <div className="auth-screen"><div className="auth-card">Loading Support Tracker…</div></div>;
  if (!user) {
    const isSetup = loginMode === "setup";
    return (
      <div className="auth-screen">
        <LoadingForm className="auth-card" onSubmit={submitAuth}>
          <div className="auth-brand"><span>ST</span><strong>Support Tracker</strong></div>
          <p className="eyebrow">{isSetup ? "FIRST-TIME SETUP" : "INTERNAL WORKSPACE"}</p>
          <h1>{isSetup ? "Create your admin account" : "Welcome back"}</h1>
          <p className="auth-description">{isSetup ? "Set up the initial Super Admin account. Your setup token is stored in the server environment." : "Sign in with your organization account."}</p>
          {isSetup && <label>Your name<input name="name" required minLength={2} autoComplete="name"/></label>}
          <label>Email address<input name="email" type="email" required autoComplete="email"/></label>
          <label>Password<input name="password" type="password" required minLength={isSetup ? 12 : 1} autoComplete={isSetup ? "new-password" : "current-password"}/></label>
          {isSetup && <label>Setup token<input name="token" type="password" required autoComplete="off"/></label>}
          {error && <div className="form-error" role="alert">{error}</div>}
          {!setupState?.setupAvailable && isSetup && <div className="info-box">First-admin creation is disabled. Set <code>BOOTSTRAP_TOKEN</code> in your local server environment, then restart the app.</div>}
          <LoadingSubmitButton className="primary-button auth-submit" loadingText="Please wait…" disabled={authSubmitting || (isSetup && !setupState?.setupAvailable)}>{isSetup ? "Create Super Admin" : "Sign in"}</LoadingSubmitButton>
          {setupState?.setupRequired && setupState.setupAvailable && <button className="link-button" type="button" disabled={authSubmitting} onClick={() => setLoginMode(isSetup ? "login" : "setup")}>{isSetup ? "Back to sign in" : "Initial setup"}</button>}
        </LoadingForm>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark">ST</div><span>Support Tracker</span></div>
        <nav className="primary-nav" aria-label="Main navigation">
          <p className="nav-label">WORKSPACE</p>
          {sections.map((item) => <button key={item} className={`nav-item ${section === item ? "active" : ""}`} aria-label={item} title={item} onClick={() => { setSection(item); if (item === "Knowledge Base" && activeProject) void loadProjectTools(activeProject.id); if (item === "AI Assistant") void loadWorkspaceAssistant(); }}><Icon>{({ Overview: "▦", Projects: "▱", "All Tickets": "▤", "My Assigned": "◉", Team: "♧", "Knowledge Base": "▣", "AI Assistant": "✦" } as Record<string, string>)[item]}</Icon><span>{item}</span>{item === "Knowledge Base" && loadingProjectTools === activeProject?.id && <Spinner/>}{item === "AI Assistant" && assistantLoading && <Spinner/>}{item === "All Tickets" && <b>{tickets.length}</b>}</button>)}
          <p className="nav-label nav-label-spaced">MANAGE</p>
          <button className="nav-item" aria-label="Team & access" title="Team & access" onClick={() => setSection("Team")}><Icon>♙</Icon><span>Team & access</span></button>
        </nav>
        <div className="sidebar-bottom">
          <div className="profile"><div className="avatar">{initials(user.name)}</div><div><strong>{user.name}</strong><span>{user.role.replaceAll("_", " ")}</span></div><LoadingButton className="signout-button" loadingText="…" onAction={signOut} title="Sign out">↪</LoadingButton></div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar"><div className="search-box"><span>⌕</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search tickets and projects…" aria-label="Search"/></div><span className="topbar-user">{user.name}</span></header>
        <div className="content">
          {error && <div className="workspace-alert" role="alert">{error}<button onClick={() => setError("")}>×</button></div>}
          {section === "Overview" && <Overview projects={projects} tickets={tickets} onTicket={openTicket} onSection={setSection}/>}
          {section === "Projects" && <ProjectsView projects={projects} canManage={["SUPER_ADMIN", "ADMIN", "PROJECT_MANAGER"].includes(user.role)} onCreate={() => { setEditingProject(null); setDialog("project"); }} onEdit={(project) => { setEditingProject(project); setDialog("project"); }} onArchive={async (project) => { if (!window.confirm(`Archive ${project.name}? Tickets and history will be retained.`)) return; try { await request(`/api/projects/${project.id}`, { method: "PATCH", body: JSON.stringify({ archived: true }) }); await reload(); } catch (archiveError) { setError(archiveError instanceof Error ? archiveError.message : "Could not archive project."); } }} onManageTeam={async (project) => { await loadProjectTools(project.id); setDialog("members"); }} onSelect={loadProjectTools} onTicket={openTicket}/>}
          {section === "All Tickets" && <TicketsView tickets={visibleTickets} projects={projects} onCreate={() => setDialog("ticket")} onTicket={openTicket}/>}
          {section === "My Assigned" && <TicketsView tickets={visibleTickets} projects={projects} onCreate={() => setDialog("ticket")} onTicket={openTicket}/>}
          {section === "Team" && <TeamView users={users} onCreate={() => setDialog("user")} onRefresh={async () => setUsers((await request<{ users: User[] }>("/api/users")).users)} onError={setError}/>}
          {section === "Knowledge Base" && <KnowledgeView projects={projects} activeProject={activeProject} notes={notes} onSelect={loadProjectTools} onCreate={() => setDialog("knowledge")} onArchive={async (note) => { if (!activeProject) return; try { await request(`/api/projects/${activeProject.id}/knowledge/${note.id}`, { method: "PATCH", body: JSON.stringify({ archived: true }) }); await loadProjectTools(activeProject.id); } catch (archiveError) { setError(archiveError instanceof Error ? archiveError.message : "Could not archive note."); } }}/>}
          {section === "AI Assistant" && <WorkspaceAssistantView
            conversations={assistantConversations}
            projects={assistantProjects}
            messages={assistantMessages}
            selectedConversationId={assistantConversationId}
            configured={assistantConfigured}
            consent={assistantConsent}
            loading={assistantLoading}
            loadingConversationId={assistantLoadingConversationId}
            onCreateTicket={createWorkspaceAssistantTicket}
            onNew={startWorkspaceConversation}
            onSelect={openWorkspaceConversation}
            onDeleteConversation={deleteWorkspaceConversation}
            onSend={sendWorkspaceMessage}
            onConsentChange={setAssistantConsent}
          />}
        </div>
      </main>

      {dialog && <div className="modal-backdrop" onMouseDown={() => setDialog(null)}><div className="modal workspace-modal" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-header"><div><p className="eyebrow">WORKSPACE</p><h2>{dialog === "project" ? "Create project" : dialog === "ticket" ? "Create support ticket" : dialog === "user" ? "Invite team member" : dialog === "members" ? "Project team" : "Add knowledge note"}</h2></div><button onClick={() => setDialog(null)}>×</button></div>
        {dialog === "project" && <LoadingForm onSubmit={(event) => runForm(event, editingProject ? `/api/projects/${editingProject.id}` : "/api/projects", editingProject ? "PATCH" : "POST", () => setDialog(null))}><label>Project name<input name="name" required minLength={2} maxLength={100} defaultValue={editingProject?.name}/></label>{!editingProject && <label>Project key<input name="key" required minLength={2} maxLength={10} placeholder="e.g. MOODLE"/></label>}<label>Description<textarea name="description" maxLength={2000} defaultValue={editingProject?.description}/></label>{!editingProject && <label>Technology tags <span className="field-hint">(comma separated)</span><input name="technologyTags" placeholder="Moodle, PHP, PostgreSQL"/></label>}<LoadingSubmitButton className="primary-button modal-submit" loadingText={editingProject ? "Saving project…" : "Creating project…"}>{editingProject ? "Save project" : "Create project"}</LoadingSubmitButton></LoadingForm>}
        {dialog === "ticket" && <LoadingForm onSubmit={async (event) => { const form = new FormData(event.currentTarget); const data: Record<string, FormDataEntryValue | null> = Object.fromEntries(form.entries()); data.assigneeId = data.assigneeId || null; data.category = data.category || null; try { await request("/api/tickets", { method: "POST", body: JSON.stringify(data) }); setDialog(null); await reload(); } catch (submitError) { setError(submitError instanceof Error ? submitError.message : "Ticket creation failed."); } }}><label>Project<LoadingSelect label="Ticket project" value={selectedProject || projects[0]?.id || ""} onChange={loadProjectTools}>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</LoadingSelect></label><label>Title<input name="title" required minLength={3} maxLength={200}/></label><label>Description<textarea name="description" required minLength={1} maxLength={20000}/></label><label>Category<select name="category" defaultValue=""><option value="">Uncategorized</option>{categories.map((category) => <option key={category.id} value={category.name}>{category.name}</option>)}</select></label><label>Priority<select name="priority" defaultValue="MEDIUM">{priorities.map((priority) => <option key={priority} value={priority}>{priority}</option>)}</select></label><label>Assign to<select name="assigneeId" defaultValue=""><option value="">Unassigned</option>{members.filter((member) => member.user.active !== false).map((member) => <option key={member.user.id} value={member.user.id}>{member.user.name}</option>)}</select></label><LoadingSubmitButton className="primary-button modal-submit" loadingText="Creating ticket…">Create ticket</LoadingSubmitButton></LoadingForm>}
        {dialog === "user" && <LoadingForm onSubmit={(event) => runForm(event, "/api/users", "POST", () => setDialog(null))}><label>Name<input name="name" required minLength={2}/></label><label>Email<input name="email" type="email" required/></label><label>Temporary password<input name="password" type="password" required minLength={12} autoComplete="new-password"/></label><label>Role<select name="role" defaultValue="DEVELOPER">{roles.map((role) => <option key={role} value={role}>{role.replaceAll("_", " ")}</option>)}</select></label><p className="field-hint">Share the temporary password securely and ask the user to change it after sign-in.</p><LoadingSubmitButton className="primary-button modal-submit" loadingText="Creating account…">Create account</LoadingSubmitButton></LoadingForm>}
        {dialog === "members" && activeProject && <div className="project-access"><p className="field-hint">Manage access to {activeProject.name}. Project membership also defines who can be assigned tickets.</p><LoadingForm onSubmit={async (event) => { const payload = Object.fromEntries(new FormData(event.currentTarget).entries()); try { await request(`/api/projects/${activeProject.id}/members`, { method: "POST", body: JSON.stringify(payload) }); await loadProjectTools(activeProject.id); } catch (memberError) { setError(memberError instanceof Error ? memberError.message : "Could not add project member."); } }}><label>Add member<select name="userId" required defaultValue=""><option value="" disabled>Select a user</option>{users.filter((candidate) => candidate.active !== false && !members.some((member) => member.user.id === candidate.id)).map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name} · {candidate.role}</option>)}</select></label><label>Project role<select name="role" defaultValue="MEMBER"><option value="MANAGER">Manager</option><option value="MEMBER">Member</option><option value="VIEWER">Viewer</option></select></label><LoadingSubmitButton className="primary-button modal-submit" loadingText="Adding member…">Add to project</LoadingSubmitButton></LoadingForm><div className="project-member-list">{members.map((member) => <div className="project-member" key={member.id}><div className="avatar small">{initials(member.user.name)}</div><div><strong>{member.user.name}</strong><LoadingSelect label={`Project role for ${member.user.name}`} value={member.role} onChange={async (role) => { try { await request(`/api/projects/${activeProject.id}/members`, { method: "PATCH", body: JSON.stringify({ userId: member.user.id, role }) }); await loadProjectTools(activeProject.id); } catch (memberError) { setError(memberError instanceof Error ? memberError.message : "Could not update member role."); } }}><option value="MANAGER">Manager</option><option value="MEMBER">Member</option><option value="VIEWER">Viewer</option></LoadingSelect></div>{member.user.id !== user.id && <LoadingButton className="text-button" loadingText="Removing…" onAction={async () => { if (!window.confirm(`Remove ${member.user.name} from this project?`)) return; try { await request(`/api/projects/${activeProject.id}/members`, { method: "DELETE", body: JSON.stringify({ userId: member.user.id }) }); await loadProjectTools(activeProject.id); } catch (memberError) { setError(memberError instanceof Error ? memberError.message : "Could not remove project member."); } }}>Remove</LoadingButton>}</div>)}</div><h3>Ticket categories</h3><LoadingForm className="category-form" onSubmit={async (event) => { const form = event.currentTarget; try { await request(`/api/projects/${activeProject.id}/categories`, { method: "POST", body: JSON.stringify({ name: new FormData(form).get("name") }) }); form.reset(); await loadProjectTools(activeProject.id); } catch (categoryError) { setError(categoryError instanceof Error ? categoryError.message : "Could not add category."); } }}><input name="name" placeholder="New category" required minLength={2}/><LoadingSubmitButton className="secondary-button" loadingText="Adding…">Add</LoadingSubmitButton></LoadingForm><div className="category-list">{categories.map((category) => <span key={category.id}>{category.name}<LoadingButton className="category-remove" title={`Remove ${category.name}`} onAction={async () => { if (!window.confirm(`Remove category ${category.name}?`)) return; try { await request(`/api/projects/${activeProject.id}/categories`, { method: "DELETE", body: JSON.stringify({ categoryId: category.id }) }); await loadProjectTools(activeProject.id); } catch (categoryError) { setError(categoryError instanceof Error ? categoryError.message : "Could not remove category."); } }}>×</LoadingButton></span>)}</div></div>}
        {dialog === "knowledge" && <LoadingForm onSubmit={(event) => { if (!activeProject) return; return runForm(event, `/api/projects/${activeProject.id}/knowledge`, "POST", () => setDialog(null)); }}><label>Project<LoadingSelect label="Note project" value={selectedProject || projects[0]?.id || ""} onChange={loadProjectTools}>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</LoadingSelect></label><label>Note title<input name="title" required minLength={2}/></label><label>Knowledge content<textarea name="content" required minLength={5}/></label><p className="field-hint">Text knowledge is available to AI only inside this project.</p><LoadingSubmitButton className="primary-button modal-submit" loadingText="Saving note…">Save note</LoadingSubmitButton></LoadingForm>}
      </div></div>}

      {selectedTicket && <div className="modal-backdrop ticket-backdrop" onMouseDown={() => setSelectedTicket(null)}><div className="ticket-detail-modal" onMouseDown={(event) => event.stopPropagation()}>
        <div className="ticket-detail-header"><div><p className="eyebrow">{selectedTicket.project.key} / {selectedTicket.key}</p><h2>{selectedTicket.title}</h2><p>{selectedTicket.project.name} · Reported by {selectedTicket.reporter?.name ?? "Team member"}</p></div><button onClick={() => setSelectedTicket(null)}>×</button></div>
        <div className="ticket-detail-controls"><label>Status<LoadingSelect label="Ticket status" value={selectedTicket.status} onChange={(value) => updateTicket({ status: value })}>{ticketStatuses.map((status) => <option key={status} value={status}>{status.replaceAll("_", " ")}</option>)}</LoadingSelect></label><label>Priority<LoadingSelect label="Ticket priority" value={selectedTicket.priority} onChange={(value) => updateTicket({ priority: value })}>{priorities.map((priority) => <option key={priority} value={priority}>{priority}</option>)}</LoadingSelect></label><label>Assignee<LoadingSelect label="Ticket assignee" value={selectedTicket.assignee?.id ?? ""} onChange={(value) => updateTicket({ assigneeId: value || null })}><option value="">Unassigned</option>{(members.length ? members.map((member) => member.user) : users).map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</LoadingSelect></label></div>
        <div className="ticket-detail-columns"><section className="ticket-detail-body"><h3>Description</h3><p className="ticket-description">{selectedTicket.description}</p><h3>Team activity</h3><div className="comment-list">{selectedTicket.comments.map((comment) => <div className="comment" key={comment.id}><div className="avatar small">{initials(comment.author.name)}</div><p><strong>{comment.author.name}</strong><span>{new Date(comment.createdAt).toLocaleString()}</span><br/>{comment.body}</p></div>)}{!selectedTicket.comments.length && <p className="field-hint">No comments yet.</p>}</div><LoadingForm className="comment-form" onSubmit={postComment}><textarea name="body" placeholder="Add logs, evidence, or an update…" required maxLength={10000}/><LoadingSubmitButton className="secondary-button" loadingText="Adding update…">Add update</LoadingSubmitButton></LoadingForm></section>
          {user && ["ADMIN", "SUPER_ADMIN"].includes(user.role) ? <aside id="investigation-panel" className="investigation-panel"><div className="ai-heading"><div className="ai-icon">✦</div><div><h3>AI investigation</h3><p>Private to Admins</p></div><LoadingButton className="text-button" loadingText="Loading…" onAction={openInvestigation}>Load history</LoadingButton></div>{!aiConfigured ? <div className="info-box">Configure <code>AI_PROVIDER</code>, <code>AI_API_KEY</code>, and <code>AI_MODEL</code> in the server&apos;s <code>.env</code> to enable AI. No placeholder answers are generated.</div> : <div className="ai-privacy-warning"><strong>Gemini free tier privacy</strong><span>Ticket details, comments, and matched project notes are sent to Google for analysis. Google may use free-tier content to improve its products. Do not submit passwords, API keys, personal data, or confidential material.</span></div>}<div className="ai-messages" aria-live="polite">{messages.map((message) => <div className={`ai-message ${message.role}`} key={message.id}>{message.role === "assistant" && message.parsed ? <InvestigationResponse result={message.parsed}/> : <p>{message.content}</p>}</div>)}{messages.length === 0 && <p className="field-hint">Ask about this ticket. If key details are missing, the assistant will ask focused questions before investigating.</p>}</div><LoadingForm className="ai-form" onSubmit={sendInvestigation}><textarea name="message" placeholder="Describe what you need to know or answer the clarification…" required maxLength={12000}/><label className="ai-consent"><input type="checkbox" name="external-data-consent" checked={aiConsent} onChange={(event) => setAiConsent(event.target.checked)} required={!aiConsent}/><span>I understand this sends ticket and project evidence to Google Gemini, and agree to the free-tier data policy.</span></label><LoadingSubmitButton className="primary-button" loadingText="Investigating…" disabled={!aiConfigured}>Send to AI</LoadingSubmitButton></LoadingForm></aside> : <aside className="investigation-panel ai-restricted"><h3>AI investigation</h3><p>Admin access is required to view or use this ticket&apos;s AI conversation.</p></aside>}</div>
      </div></div>}
      {notice && <div className="toast" role="status" aria-live="polite">{notice}</div>}
    </div>
  );
}

function Overview({ projects, tickets, onTicket, onSection }: { projects: Project[]; tickets: Ticket[]; onTicket: (ticket: Ticket) => void; onSection: (section: Section) => void }) {
  const openCount = tickets.filter((ticket) => !["RESOLVED", "CLOSED"].includes(ticket.status)).length;
  const inProgress = tickets.filter((ticket) => ticket.status === "IN_PROGRESS").length;
  const needsInfo = tickets.filter((ticket) => ticket.status === "NEEDS_INFO").length;
  const resolved = tickets.filter((ticket) => ticket.status === "RESOLVED" || ticket.status === "CLOSED").length;
  return <><section className="page-heading"><div><p className="eyebrow">SUPPORT WORKSPACE</p><h1>Overview</h1><p className="subtitle">Live project and ticket activity.</p></div><button className="primary-button" onClick={() => onSection("All Tickets")}>View tickets →</button></section>
    <section className="metrics"><Metric label="Open tickets" value={openCount} hint="Across your projects"/><Metric label="In progress" value={inProgress} hint="Actively being worked"/><Metric label="Needs information" value={needsInfo} hint="Waiting on evidence"/><Metric label="Resolved / closed" value={resolved} hint="Completed work"/></section>
    <section className="dashboard-grid"><article className="panel ticket-panel"><div className="panel-header"><div><h2>Recent tickets</h2><p>Latest active work</p></div><button className="text-button" onClick={() => onSection("All Tickets")}>All tickets →</button></div><div className="ticket-table">{tickets.slice(0, 8).map((ticket) => <TicketRow key={ticket.id} ticket={ticket} onClick={() => onTicket(ticket)}/>)}{tickets.length === 0 && <div className="empty-state">No tickets yet. Create a project and add your first ticket.</div>}</div></article><article className="panel ai-panel"><div className="ai-heading"><div className="ai-icon">✦</div><div><h2>Projects</h2><p>{projects.length} active workspaces</p></div></div><div className="ai-list">{projects.slice(0, 6).map((project) => <button className="ai-item" key={project.id} onClick={() => onSection("Projects")}><span className="ai-status ready"/><div><strong>{project.name}</strong><p>{project.key} · {project._count?.tickets ?? 0} tickets</p></div></button>)}{projects.length === 0 && <p className="field-hint">Create your first project to start tracking support work.</p>}</div><button className="secondary-button" onClick={() => onSection("Projects")}>Manage projects →</button></article></section>
  </>;
}

function Metric({ label, value, hint }: { label: string; value: number; hint: string }) {
  return <article className="metric-card"><div className="metric-title"><span>{label}</span></div><strong>{value}</strong><p>{hint}</p></article>;
}

function TicketRow({ ticket, onClick }: { ticket: Ticket; onClick: () => void | Promise<void> }) {
  return <LoadingButton className="ticket-row" onAction={onClick}><div className="ticket-main"><div className="ticket-meta"><span>{ticket.key}</span><i>•</i><span>{ticket.project.name}</span></div><strong>{ticket.title}</strong></div><span className={`status status-${ticket.status.toLowerCase().replaceAll("_", "-")}`}>{ticket.status.replaceAll("_", " ")}</span><span className={`priority priority-${ticket.priority.toLowerCase()}`}><i/>{ticket.priority}</span><div className="assignee" title={ticket.assignee?.name ?? "Unassigned"}>{ticket.assignee ? initials(ticket.assignee.name) : "—"}</div><span className="ticket-signals">{ticket._count?.comments ?? 0} updates</span></LoadingButton>;
}

function TicketsView({ tickets, projects, onCreate, onTicket }: { tickets: Ticket[]; projects: Project[]; onCreate: () => void; onTicket: (ticket: Ticket) => void }) {
  return <><section className="page-heading"><div><p className="eyebrow">SUPPORT WORKSPACE</p><h1>Tickets</h1><p className="subtitle">Search, assign, and track your team&apos;s work.</p></div><button className="primary-button" onClick={onCreate}>＋ New ticket</button></section><div className="panel ticket-panel"><div className="panel-header"><div><h2>Ticket queue</h2><p>{tickets.length} tickets · {projects.length} projects</p></div></div><div className="ticket-table">{tickets.map((ticket) => <TicketRow key={ticket.id} ticket={ticket} onClick={() => onTicket(ticket)}/>)}{tickets.length === 0 && <div className="empty-state">No tickets found. Create your first ticket.</div>}</div></div></>;
}

function ProjectsView({ projects, canManage, onCreate, onEdit, onArchive, onManageTeam, onSelect, onTicket }: { projects: Project[]; canManage: boolean; onCreate: () => void; onEdit: (project: Project) => void; onArchive: (project: Project) => void | Promise<void>; onManageTeam: (project: Project) => void | Promise<void>; onSelect: (id: string) => void | Promise<void>; onTicket: (ticket: Ticket) => void | Promise<void> }) {
  const [openedProject, setOpenedProject] = useState<string | null>(null);
  const [projectTickets, setProjectTickets] = useState<Ticket[]>([]);
  const [loadingProject, setLoadingProject] = useState<string | null>(null);
  const [loadError, setLoadError] = useState("");
  async function showProject(project: Project) {
    setLoadingProject(project.id);
    setLoadError("");
    try {
      await onSelect(project.id);
      const result = await request<{ tickets: Ticket[] }>(`/api/tickets?projectId=${project.id}`);
      setProjectTickets(result.tickets);
      setOpenedProject(project.id);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not open project workspace.");
    } finally {
      setLoadingProject(null);
    }
  }
  return <><section className="page-heading"><div><p className="eyebrow">WORKSPACE</p><h1>Projects</h1><p className="subtitle">Project-scoped tickets, knowledge, and team access.</p></div>{canManage && <button className="primary-button" onClick={onCreate}>＋ New project</button>}</section>{loadError && <div className="workspace-alert" role="alert">{loadError}<button onClick={() => setLoadError("")}>×</button></div>}<div className="project-grid">{projects.map((project) => <article className="panel project-card" key={project.id}><div className="project-key">{project.key}</div><h2>{project.name}</h2><p>{project.description || "No project description yet."}</p><div className="project-stat"><span>{project._count?.tickets ?? 0} tickets</span><span>{project._count?.members ?? 0} members</span></div><LoadingButton className="secondary-button" loadingText="Opening workspace…" disabled={loadingProject !== null && loadingProject !== project.id} onAction={() => showProject(project)}>Open workspace →</LoadingButton>{canManage && <div className="project-actions"><button onClick={() => onEdit(project)}>Edit</button><LoadingButton className="project-action-button" loadingText="Loading…" onAction={() => onManageTeam(project)}>Team & categories</LoadingButton><LoadingButton className="project-action-button" loadingText="Archiving…" onAction={() => onArchive(project)}>Archive</LoadingButton></div>}</article>)}{!projects.length && <div className="empty-state panel">No projects yet. Create one to begin.</div>}</div>{openedProject && <div className="panel project-tickets"><div className="panel-header"><div><h2>{projects.find((project) => project.id === openedProject)?.name} tickets</h2><p>Project workspace ticket list</p></div><button className="text-button" onClick={() => setOpenedProject(null)}>Close</button></div><div className="ticket-table">{projectTickets.map((ticket) => <TicketRow key={ticket.id} ticket={ticket} onClick={() => onTicket(ticket)}/>)}{projectTickets.length === 0 && <div className="empty-state">No tickets in this project.</div>}</div></div>}</>;
}

function TeamView({ users, onCreate, onRefresh, onError }: { users: User[]; onCreate: () => void; onRefresh: () => Promise<void>; onError: (message: string) => void }) {
  async function toggleActive(user: User) {
    try {
      await request(`/api/users/${user.id}`, { method: "PATCH", body: JSON.stringify({ active: user.active === false }) });
      await onRefresh();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Could not update account.");
    }
  }
  async function updateRole(user: User, role: string) {
    try {
      await request(`/api/users/${user.id}`, { method: "PATCH", body: JSON.stringify({ role }) });
      await onRefresh();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Could not update role.");
    }
  }
  return <><section className="page-heading"><div><p className="eyebrow">ACCESS CONTROL</p><h1>Team members</h1><p className="subtitle">Manage internal accounts and workspace roles.</p></div><button className="primary-button" onClick={onCreate}>＋ Add member</button></section><div className="panel team-list"><div className="team-row team-heading"><span>Member</span><span>Role</span><span>Status</span><span>Access</span></div>{users.map((member) => <div className="team-row" key={member.id}><div className="team-person"><div className="avatar small">{initials(member.name)}</div><div><strong>{member.name}</strong><span>{member.email}</span></div></div><LoadingSelect label={`Role for ${member.name}`} value={member.role} disabled={member.role === "SUPER_ADMIN"} onChange={(role) => updateRole(member, role)}>{["SUPER_ADMIN", ...roles].map((role) => <option value={role} key={role}>{role.replaceAll("_", " ")}</option>)}</LoadingSelect><span className={member.active === false ? "inactive-pill" : "active-pill"}>{member.active === false ? "Inactive" : "Active"}</span><LoadingButton className="text-button" loadingText="Updating…" disabled={member.role === "SUPER_ADMIN"} onAction={() => toggleActive(member)}>{member.active === false ? "Reactivate" : "Deactivate"}</LoadingButton></div>)}{users.length === 0 && <div className="empty-state">You need Admin access to manage accounts.</div>}</div></>;
}

function KnowledgeView({ projects, activeProject, notes, onSelect, onCreate, onArchive }: { projects: Project[]; activeProject?: Project; notes: Note[]; onSelect: (id: string) => void | Promise<void>; onCreate: () => void; onArchive: (note: Note) => void | Promise<void> }) {
  return <><section className="page-heading"><div><p className="eyebrow">PROJECT KNOWLEDGE</p><h1>Knowledge base</h1><p className="subtitle">Private technical notes available to the matching project&apos;s investigation context.</p></div><button className="primary-button" onClick={onCreate} disabled={!projects.length}>＋ Add note</button></section><div className="knowledge-toolbar"><label>Project<LoadingSelect label="Knowledge project" value={activeProject?.id ?? ""} onChange={onSelect}>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</LoadingSelect></label><span>{notes.length} active notes</span></div><div className="knowledge-grid">{notes.map((note) => <article className="panel knowledge-card" key={note.id}><div className="knowledge-symbol">≡</div><h2>{note.title}</h2><p>{note.content}</p><footer><span>Updated {new Date(note.updatedAt).toLocaleDateString()}</span><LoadingButton className="text-button" loadingText="Archiving…" onAction={() => onArchive(note)}>Archive</LoadingButton></footer></article>)}{!notes.length && <div className="empty-state panel">No notes yet. Add verified project details, runbooks, or troubleshooting guidance.</div>}</div></>;
}
