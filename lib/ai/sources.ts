export type SourceKind = "reference" | "project" | "ticket" | "knowledge" | "web";

export type Source = {
  id: string;
  kind: SourceKind;
  title: string;
  text: string;
  projectId?: string;
  projectName?: string;
  url?: string;
  /** Knowledge notes only: false until a project manager has verified the note. */
  verified?: boolean;
};

export type Citation = {
  sourceId: string;
  reason: string;
  quote?: string;
  kind: SourceKind;
  title: string;
  projectId?: string;
  projectName?: string;
  url?: string;
};

export type Trust = "REFERENCE" | "PROJECT" | "WEB" | "UNVERIFIED" | "";

const MIN_QUOTE_LENGTH = 12;

function normalize(text: string) {
  return text
    .toLowerCase()
    .replace(/[`*_>#|]/g, "")
    .replace(/[“”"']/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function quoteIsInSource(quote: string, source: Source) {
  const needle = normalize(quote).replace(/^[.…\- ]+|[.…\- ]+$/g, "");
  if (needle.length < MIN_QUOTE_LENGTH) return false;
  return normalize(`${source.title}\n${source.text}`).includes(needle);
}

/** Keeps only citations whose source exists and really contains the quoted words. */
export function verifyCitations(
  cited: { sourceId: string; reason: string; quote: string }[],
  sources: Source[],
): { citations: Citation[]; rejected: number } {
  const index = new Map(sources.map((source) => [source.id, source]));
  const citations: Citation[] = [];
  const seen = new Set<string>();
  let rejected = 0;
  for (const item of cited) {
    const source = index.get(item.sourceId);
    if (!source || !quoteIsInSource(item.quote, source)) {
      rejected++;
      continue;
    }
    if (seen.has(source.id)) continue;
    seen.add(source.id);
    citations.push({
      sourceId: source.id,
      reason: item.reason,
      quote: item.quote,
      kind: source.kind,
      title: source.title,
      projectId: source.projectId,
      projectName: source.projectName,
      url: source.url,
    });
  }
  return { citations, rejected };
}

/** Computed by the server from verified citations; the model cannot set it. */
export function trustLevel(citations: Citation[], sources: Source[]): Exclude<Trust, ""> {
  const verifiedById = new Map(sources.map((source) => [source.id, source.verified]));
  if (citations.some((citation) => citation.kind === "reference")) return "REFERENCE";
  if (citations.some((citation) => citation.kind === "web")) return "WEB";
  if (citations.some((citation) => citation.kind !== "knowledge" || verifiedById.get(citation.sourceId) !== false)) return "PROJECT";
  return "UNVERIFIED";
}

/** Removes inline [ID] markers so they cannot be confused with the sources of a later turn. */
export function stripSourceMarkers(text: string) {
  return text.replace(/\s?\[(?:(?:M|N|W|P)-[A-Z0-9-]+|[A-Z][A-Z0-9]{1,9}-\d{4}|[TKPW]\d{1,2})(?:\s*,\s*[A-Z0-9-]+)*\]/g, "");
}
