import type { z } from "zod";

export class AiError extends Error {
  constructor(message: string, public status = 502) {
    super(message);
  }
}

export type AiConfig = { provider: "gemini" | "openai-compatible"; model: string; apiKey: string; baseUrl?: string };
export type ChatTurn = { role: "user" | "assistant"; content: string };
export type Usage = { inputTokens: number; outputTokens: number };

export function getAiConfig(env: Record<string, string | undefined> = process.env): AiConfig | null {
  const provider = env.AI_PROVIDER?.toLowerCase();
  if (!env.AI_API_KEY || !env.AI_MODEL) return null;
  if (provider === "gemini") {
    return /^[a-zA-Z0-9._-]+$/.test(env.AI_MODEL) ? { provider, model: env.AI_MODEL, apiKey: env.AI_API_KEY } : null;
  }
  if (provider === "openai-compatible" && env.AI_BASE_URL) return { provider, model: env.AI_MODEL, apiKey: env.AI_API_KEY, baseUrl: env.AI_BASE_URL };
  return null;
}

export const NOT_CONFIGURED = "AI is not configured. Set AI_PROVIDER, AI_API_KEY, and AI_MODEL in the server environment.";

const RETRY_STATUSES = new Set([429, 500, 502, 503, 504]);
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function postWithRetry(url: string, init: RequestInit, signal?: AbortSignal, attempts = 3): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    const timeout = AbortSignal.timeout(45000);
    let response: Response | null = null;
    try {
      response = await fetch(url, { ...init, cache: "no-store", signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    } catch (error) {
      if (signal?.aborted) throw new AiError("The request was cancelled.", 499);
      if (attempt >= attempts) {
        console.error("AI provider could not be reached.", error);
        throw new AiError("The AI provider could not be reached. Check the network, then retry.");
      }
    }
    if (response?.ok) return response;
    if (response && (!RETRY_STATUSES.has(response.status) || attempt >= attempts)) {
      console.error("AI provider returned HTTP", response.status);
      throw new AiError(
        response.status === 429
          ? "The AI provider's usage limit was reached. Wait a minute and retry."
          : `AI provider request failed (HTTP ${response.status}).`,
        response.status === 429 ? 429 : 502,
      );
    }
    await wait(700 * attempt * attempt);
  }
}

type JsonRequest<T> = {
  system: string;
  history: ChatTurn[];
  user: string;
  schema: z.ZodType<T>;
  geminiSchema: object;
  maxOutputTokens?: number;
  signal?: AbortSignal;
};

export type JsonModel = <T>(request: JsonRequest<T>) => Promise<{ data: T; usage: Usage }>;

function parseJson(raw: string): unknown {
  const trimmed = raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  return JSON.parse(trimmed);
}

/** Calls the configured model and returns schema-valid JSON, with one repair attempt. */
export function createJsonModel(config: AiConfig): JsonModel {
  return async function callModel<T>(request: JsonRequest<T>) {
    const usage: Usage = { inputTokens: 0, outputTokens: 0 };
    const maxOutputTokens = request.maxOutputTokens ?? 2048;
    let turns: ChatTurn[] = [...request.history, { role: "user", content: request.user }];
    for (let attempt = 1; attempt <= 2; attempt++) {
      const gemini = config.provider === "gemini";
      const url = gemini
        ? `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent`
        : config.baseUrl!;
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (gemini) headers["x-goog-api-key"] = config.apiKey;
      else headers.authorization = `Bearer ${config.apiKey}`;
      const limit = maxOutputTokens * attempt;
      const body = gemini
        ? {
            systemInstruction: { parts: [{ text: request.system }] },
            contents: turns.map((turn) => ({ role: turn.role === "assistant" ? "model" : "user", parts: [{ text: turn.content }] })),
            generationConfig: { responseMimeType: "application/json", responseSchema: request.geminiSchema, temperature: 0.1, maxOutputTokens: limit },
          }
        : {
            model: config.model,
            max_tokens: limit,
            temperature: 0.1,
            response_format: { type: "json_object" },
            messages: [{ role: "system", content: request.system }, ...turns],
          };
      const response = await postWithRetry(url, { method: "POST", headers, body: JSON.stringify(body) }, request.signal);
      const payload = await response.json().catch(() => null);
      usage.inputTokens += Number(gemini ? payload?.usageMetadata?.promptTokenCount : payload?.usage?.prompt_tokens) || 0;
      usage.outputTokens += Number(gemini ? payload?.usageMetadata?.candidatesTokenCount : payload?.usage?.completion_tokens) || 0;
      const raw: unknown = gemini
        ? payload?.candidates?.[0]?.content?.parts?.map((part: { text?: unknown }) => (typeof part.text === "string" ? part.text : "")).join("")
        : payload?.choices?.[0]?.message?.content;
      let problem = "The reply was empty.";
      if (typeof raw === "string" && raw) {
        try {
          const result = request.schema.safeParse(parseJson(raw));
          if (result.success) return { data: result.data, usage };
          problem = result.error.issues.slice(0, 4).map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ");
        } catch {
          problem = "The reply was not complete, valid JSON.";
        }
      }
      turns = [
        ...request.history,
        { role: "user", content: `${request.user}\n\nYour previous reply was rejected (${problem}). Reply again with complete JSON only, and be concise.` },
      ];
    }
    throw new AiError("The AI reply was not in a usable format. Please retry.");
  };
}
