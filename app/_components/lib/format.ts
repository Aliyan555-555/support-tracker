export const TICKET_STATUSES = ["OPEN", "IN_PROGRESS", "NEEDS_INFO", "BLOCKED", "TESTING", "RESOLVED", "CLOSED"];
export const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];
export const ACCOUNT_ROLES = ["ADMIN", "PROJECT_MANAGER", "DEVELOPER", "VIEWER"];
export const CLOSED_STATUSES = ["RESOLVED", "CLOSED"];

export const isOpen = (ticket: { status: string }) => !CLOSED_STATUSES.includes(ticket.status);

export function label(value: string) {
  const text = value.replaceAll("_", " ").toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function initials(name: string) {
  return name.split(/\s+/).slice(0, 2).map((part) => part[0] ?? "").join("").toUpperCase();
}

export const dateTime = (value: string) => new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
export const date = (value: string) => new Date(value).toLocaleDateString(undefined, { dateStyle: "medium" });

export function ageInDays(value: string, now: number) {
  return Math.max(0, Math.floor((now - new Date(value).getTime()) / 86_400_000));
}

export function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatInlineList(line: string) {
  const numbered = Array.from(line.matchAll(/(^|\s)(\d{1,2})\.\s+/g), (match) => ({
    number: Number(match[2]), start: match.index! + match[1].length, body: match.index! + match[0].length,
  }));
  for (let first = 0; first < numbered.length - 1; first++) {
    let last = first;
    while (last + 1 < numbered.length && numbered[last + 1].number === numbered[last].number + 1) last++;
    if (last === first) continue;
    const prefix = line.slice(0, numbered[first].start).trimEnd();
    const items = numbered.slice(first, last + 1).map((marker, index) =>
      `${marker.number}. ${line.slice(marker.body, numbered[first + index + 1]?.start ?? line.length).trim()}`);
    return `${prefix}${prefix ? "\n\n" : ""}${items.join("\n")}`;
  }
  const bullets = Array.from(line.matchAll(/(^|\s)•\s+/g), (match) => ({ start: match.index! + match[1].length, body: match.index! + match[0].length }));
  if (bullets.length < 2) return line;
  const prefix = line.slice(0, bullets[0].start).trimEnd();
  const items = bullets.map((marker, index) => `- ${line.slice(marker.body, bullets[index + 1]?.start ?? line.length).trim()}`);
  return `${prefix}${prefix ? "\n\n" : ""}${items.join("\n")}`;
}

/** Breaks lists the model wrote on a single line into real Markdown lists, leaving code blocks alone. */
export function formatAssistantMarkdown(content: string) {
  let fence: string | null = null;
  return content.split(/\r?\n/).map((line) => {
    const marker = /^\s*(`{3,}|~{3,})/.exec(line);
    if (marker) {
      if (!fence) fence = marker[1][0];
      else if (fence === marker[1][0]) fence = null;
      return line;
    }
    return fence ? line : formatInlineList(line);
  }).join("\n");
}
