"use client";

import { createContext, ReactNode, useCallback, useContext, useRef, useState } from "react";
import { initials, label } from "../lib/format";

type Toast = { id: number; text: string; tone: "success" | "error" };
export type Notify = (text: string, tone?: Toast["tone"]) => void;

const ToastContext = createContext<Notify>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const region = useRef<HTMLDivElement>(null);
  const nextId = useRef(0);
  const dismiss = useCallback((id: number) => setToasts((current) => current.filter((toast) => toast.id !== id)), []);
  const notify = useCallback<Notify>((text, tone = "success") => {
    const id = ++nextId.current;
    setToasts((current) => [...current.slice(-3), { id, text, tone }]);
    // Re-opening the popover moves it above any dialog that opened after it.
    const element = region.current;
    if (element && "showPopover" in element) {
      if (element.matches(":popover-open")) element.hidePopover();
      element.showPopover();
    }
    window.setTimeout(() => dismiss(id), tone === "error" ? 8000 : 3500);
  }, [dismiss]);
  return (
    <ToastContext.Provider value={notify}>
      {children}
      <div className="toasts" popover="manual" ref={region}>
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast toast-${toast.tone}`} role={toast.tone === "error" ? "alert" : "status"}>
            <span aria-hidden="true">{toast.tone === "error" ? "!" : "✓"}</span>
            <p>{toast.text}</p>
            <button type="button" aria-label="Dismiss" onClick={() => dismiss(toast.id)}>×</button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="alert alert-error alert-row" role="alert">
      <span>{message}</span>
      {onRetry && <button type="button" className="btn btn-small" onClick={onRetry}>Retry</button>}
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function PageHeading({ title, subtitle, actions }: { title: string; subtitle: ReactNode; actions?: ReactNode }) {
  return (
    <header className="page-heading">
      <div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export const Avatar = ({ name }: { name?: string }) => (
  <span className="avatar" title={name ?? "Unassigned"}>{name ? initials(name) : "—"}</span>
);

export const StatusPill = ({ status }: { status: string }) => (
  <span className={`pill status-${status.toLowerCase().replaceAll("_", "-")}`}>{label(status)}</span>
);

export const PriorityTag = ({ priority }: { priority: string }) => (
  <span className={`priority priority-${priority.toLowerCase()}`}>{label(priority)}</span>
);
