"use client";

import { ReactNode, useEffect, useId, useRef } from "react";

/** A modal built on the native dialog element: focus is trapped and Esc closes it. */
export function Dialog({ title, subtitle, onClose, children, drawer = false }: {
  title: ReactNode; subtitle?: ReactNode; onClose: () => void; children: ReactNode; drawer?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const element = ref.current;
    if (element && !element.open) element.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={drawer ? "dialog dialog-drawer" : "dialog"}
      aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onMouseDown={(event) => { if (event.target === ref.current) onClose(); }}
    >
      <div className="dialog-panel">
        <header className="dialog-header">
          <div>
            {subtitle && <p className="eyebrow">{subtitle}</p>}
            <h2 id={titleId}>{title}</h2>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>×</button>
        </header>
        <div className="dialog-body">{children}</div>
      </div>
    </dialog>
  );
}
