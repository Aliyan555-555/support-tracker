import { postWithRetry, type AiConfig, type Usage } from "./provider";
import { redact } from "./redact";
import type { Source } from "./sources";

const ALLOWED_DOMAINS = /(^|\.)(moodle\.org|moodle\.com|moodledev\.io)$/i;

type Chunk = { web?: { uri?: string; title?: string } };
type Support = { segment?: { text?: string }; groundingChunkIndices?: number[] };

/** Turns Gemini grounding metadata into sources, keeping only official Moodle domains. */
export function webSources(metadata: { groundingChunks?: Chunk[]; groundingSupports?: Support[] } | undefined): Source[] {
  const chunks = metadata?.groundingChunks ?? [];
  const sources: Source[] = [];
  chunks.forEach((chunk, index) => {
    const domain = chunk.web?.title?.trim() ?? "";
    const url = chunk.web?.uri ?? "";
    if (!ALLOWED_DOMAINS.test(domain) || !url.startsWith("https://")) return;
    const text = (metadata?.groundingSupports ?? [])
      .filter((support) => support.groundingChunkIndices?.includes(index))
      .map((support) => support.segment?.text?.trim())
      .filter(Boolean)
      .join("\n");
    if (!text) return;
    sources.push({ id: `W${sources.length + 1}`, kind: "web", title: `${domain} (web search)`, text: text.slice(0, 1200), url });
  });
  return sources.slice(0, 3);
}

export type WebSearch = (question: string, signal?: AbortSignal) => Promise<{ sources: Source[]; usage: Usage }>;

/** Optional Google Search grounding. Gemini only, enabled with AI_SEARCH_GROUNDING=true. */
export function createWebSearch(config: AiConfig, env: Record<string, string | undefined> = process.env): WebSearch | undefined {
  if (config.provider !== "gemini" || env.AI_SEARCH_GROUNDING !== "true") return undefined;
  return async (question, signal) => {
    const usage: Usage = { inputTokens: 0, outputTokens: 0 };
    try {
      const response = await postWithRetry(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent`,
        {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": config.apiKey },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: `Search the official Moodle documentation (docs.moodle.org) and answer briefly with facts only: ${redact(question).slice(0, 600)}` }] }],
            tools: [{ google_search: {} }],
            generationConfig: { temperature: 0, maxOutputTokens: 800 },
          }),
        },
        signal,
        1,
      );
      const payload = await response.json();
      usage.inputTokens = Number(payload?.usageMetadata?.promptTokenCount) || 0;
      usage.outputTokens = Number(payload?.usageMetadata?.candidatesTokenCount) || 0;
      return { sources: webSources(payload?.candidates?.[0]?.groundingMetadata), usage };
    } catch (error) {
      // Search is an enhancement; the answer is still produced and labelled by what it can cite.
      console.error("Web search grounding was unavailable.", error instanceof Error ? error.message : error);
      return { sources: [], usage };
    }
  };
}
