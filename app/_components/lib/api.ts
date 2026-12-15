export async function request<T>(url: string, init?: RequestInit): Promise<T> {
  // Uploads send FormData, whose content type (with its boundary) the browser must set itself.
  const json = typeof init?.body === "string";
  const response = await fetch(url, {
    ...init,
    headers: { ...(json ? { "content-type": "application/json" } : {}), ...init?.headers },
    credentials: "same-origin",
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error ?? `Request failed (${response.status}).`);
  return result as T;
}

export const send = <T = unknown>(url: string, method: string, body?: unknown, signal?: AbortSignal) =>
  request<T>(url, { method, signal, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

export const errorText = (error: unknown, fallback = "Something went wrong. Try again.") =>
  error instanceof TypeError ? "Could not reach the server. Check your connection and try again."
    : error instanceof Error && error.message ? error.message : fallback;
