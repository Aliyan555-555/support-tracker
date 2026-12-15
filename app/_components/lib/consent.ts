"use client";

import { useCallback, useSyncExternalStore } from "react";

const CHANGE = "support-tracker:consent";

function subscribe(listener: () => void) {
  window.addEventListener(CHANGE, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(CHANGE, listener);
    window.removeEventListener("storage", listener);
  };
}

let memory: Record<string, boolean> = {};

/** The AI data notice is accepted once per user in this browser. */
export function useAiConsent(userId: string) {
  const key = `support-tracker:ai-consent:${userId}`;
  const accepted = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return window.localStorage.getItem(key) === "yes" || Boolean(memory[key]);
      } catch {
        return Boolean(memory[key]);
      }
    },
    () => false,
  );
  const accept = useCallback(() => {
    memory = { ...memory, [key]: true };
    try {
      window.localStorage.setItem(key, "yes");
    } catch {
      // Private mode: the choice lasts until the page is reloaded.
    }
    window.dispatchEvent(new Event(CHANGE));
  }, [key]);
  return [accepted, accept] as const;
}
