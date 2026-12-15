"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

const CHANGE = "support-tracker:url";

function subscribe(listener: () => void) {
  window.addEventListener("popstate", listener);
  window.addEventListener(CHANGE, listener);
  return () => {
    window.removeEventListener("popstate", listener);
    window.removeEventListener(CHANGE, listener);
  };
}

/** Changes query parameters. A null or empty value removes the parameter. */
export function setParams(changes: Record<string, string | null>, mode: "push" | "replace" = "push") {
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(changes)) {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  if (url.search === window.location.search) return;
  window.history[mode === "push" ? "pushState" : "replaceState"](null, "", `${url.pathname}${url.search}`);
  window.dispatchEvent(new Event(CHANGE));
}

/** The current view, filters and open ticket live in the URL, so reload, back and shared links work. */
export function useParams() {
  const search = useSyncExternalStore(subscribe, () => window.location.search, () => "");
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const get = useCallback((key: string) => params.get(key) ?? "", [params]);
  return { get };
}
