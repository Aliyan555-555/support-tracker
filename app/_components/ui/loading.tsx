"use client";

import { createContext, FormEvent, ReactNode, useContext, useState } from "react";
import { errorText } from "../lib/api";

const PendingContext = createContext(false);

export function Spinner({ large = false }: { large?: boolean }) {
  return <span className={large ? "spinner spinner-large" : "spinner"} aria-hidden="true" />;
}

export function LoadingSubmitButton({ children, loadingText = "Saving…", className = "btn btn-primary", disabled = false }: {
  children: ReactNode; loadingText?: string; className?: string; disabled?: boolean;
}) {
  const pending = useContext(PendingContext);
  return (
    <button className={className} type="submit" disabled={disabled || pending} aria-busy={pending}>
      {pending && <Spinner />}
      {pending ? loadingText : children}
    </button>
  );
}

/** A button that shows a spinner while its action runs. Failures go to onError. */
export function LoadingButton({ children, onAction, loadingText, className = "btn", disabled = false, title, onError }: {
  children: ReactNode; onAction: () => unknown | Promise<unknown>; loadingText?: string; className?: string;
  disabled?: boolean; title?: string; onError?: (message: string) => void;
}) {
  const [pending, setPending] = useState(false);
  async function run() {
    if (pending) return;
    setPending(true);
    try {
      await onAction();
    } catch (error) {
      onError?.(errorText(error));
    } finally {
      setPending(false);
    }
  }
  return (
    <button className={className} type="button" title={title} aria-label={title} disabled={disabled || pending} aria-busy={pending} onClick={() => void run()}>
      {pending && <Spinner />}
      {pending ? loadingText ?? children : children}
    </button>
  );
}

/** A form that blocks double submits and shows its own error next to the fields. */
export function LoadingForm({ children, onSubmit, className = "form", resetOnSuccess = false }: {
  children: ReactNode; onSubmit: (data: FormData) => unknown | Promise<unknown>; className?: string; resetOnSuccess?: boolean;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setPending(true);
    setError("");
    try {
      await onSubmit(data);
      if (resetOnSuccess) form.reset();
    } catch (submitError) {
      setError(errorText(submitError));
    } finally {
      setPending(false);
    }
  }
  return (
    <PendingContext.Provider value={pending}>
      <form className={className} aria-busy={pending} onSubmit={(event) => void submit(event)}>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        {children}
      </form>
    </PendingContext.Provider>
  );
}

export function LoadingSelect({ value, onChange, children, label, disabled = false, onError }: {
  value: string; onChange: (value: string) => unknown | Promise<unknown>; children: ReactNode; label: string;
  disabled?: boolean; onError?: (message: string) => void;
}) {
  const [pending, setPending] = useState(false);
  async function change(next: string) {
    setPending(true);
    try {
      await onChange(next);
    } catch (error) {
      onError?.(errorText(error));
    } finally {
      setPending(false);
    }
  }
  return (
    <span className="loading-select">
      <select aria-label={label} value={value} disabled={disabled || pending} onChange={(event) => void change(event.target.value)}>
        {children}
      </select>
      {pending && <Spinner />}
    </span>
  );
}

export function Skeleton({ rows = 4, variant = "row" }: { rows?: number; variant?: "row" | "card" | "text" }) {
  return (
    <div className={`skeletons skeletons-${variant}`} role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, index) => <span key={index} className={`skeleton skeleton-${variant}`} />)}
    </div>
  );
}
