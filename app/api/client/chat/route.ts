import { z } from "zod";
import { runAssistant } from "@/lib/ai/assistant";
import { AiError, createJsonModel, getAiConfig, NOT_CONFIGURED } from "@/lib/ai/provider";
import { createWebSearch } from "@/lib/ai/search";
import { presentMessage } from "@/lib/ai/stored";
import { enforceAiQuota } from "@/lib/ai-quota";
import { loadClient } from "@/lib/client-access";
import { updateClientDraft } from "@/lib/client-draft";
import { db } from "@/lib/db";
import { jsonError, requireSameOrigin } from "@/lib/http";

const requestInput = z.object({
  message: z.string().trim().min(1).max(8000),
  conversationId: z.string().cuid().optional(),
  consent: z.literal(true),
});

/** What the client is told about the request behind a chat. */
const draftSelect = { select: { status: true, title: true, ticket: { select: { key: true, status: true } } } } as const;

/** Clients see the answer and public sources only, never internal note or ticket citations. */
function presentForClient(message: Parameters<typeof presentMessage>[0]) {
  const { id, role, content, createdAt, warning, citations } = presentMessage(message);
  return { id, role, content, createdAt, warning, citations: citations.filter((citation) => citation.kind === "reference" || citation.kind === "web") };
}

export async function GET(request: Request) {
  const client = await loadClient();
  if ("error" in client) return client.error;
  const { user, project } = client;
  const mine = { userId: user.id, projectId: project.id, deletedAt: null };

  const conversationId = new URL(request.url).searchParams.get("conversationId");
  if (conversationId) {
    const conversation = await db.workspaceAiConversation.findFirst({
      where: { id: conversationId, ...mine },
      include: { messages: { orderBy: { createdAt: "desc" }, take: 100 }, draft: draftSelect },
    });
    if (!conversation) return jsonError("Conversation not found.", 404);
    return Response.json({ messages: conversation.messages.reverse().map(presentForClient), draft: conversation.draft });
  }

  const conversations = await db.workspaceAiConversation.findMany({
    where: mine,
    orderBy: { updatedAt: "desc" },
    take: 50,
    select: { id: true, title: true, updatedAt: true, draft: draftSelect },
  });
  return Response.json({ conversations, project: { name: project.name, key: project.key }, configured: Boolean(getAiConfig()) });
}

export async function POST(request: Request) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const client = await loadClient();
  if ("error" in client) return client.error;
  const { user, project } = client;
  const parsed = requestInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Confirm the AI data notice and enter a message (up to 8,000 characters).", 400);
  const config = getAiConfig();
  if (!config) return jsonError(NOT_CONFIGURED, 503);

  let conversation: { id: string; title: string } | null = null;
  let history: { role: string; content: string; warning: string | null }[] = [];
  if (parsed.data.conversationId) {
    conversation = await db.workspaceAiConversation.findFirst({
      where: { id: parsed.data.conversationId, userId: user.id, projectId: project.id, deletedAt: null },
      select: { id: true, title: true },
    });
    if (!conversation) return jsonError("Conversation not found.", 404);
    history = (await db.workspaceAiMessage.findMany({
      where: { conversationId: conversation.id },
      orderBy: { createdAt: "desc" },
      take: 6,
      select: { role: true, content: true, warning: true },
    })).reverse();
  }

  const limited = await enforceAiQuota(user.id);
  if (limited) return limited;

  // Only what this client may know: notes opened to clients, and their own requests.
  const [notes, requests] = await Promise.all([
    db.knowledgeNote.findMany({
      where: { projectId: project.id, archived: false, clientVisible: true, status: "VERIFIED" },
      orderBy: { updatedAt: "desc" },
      take: 200,
      select: { id: true, projectId: true, title: true, content: true, status: true },
    }),
    db.clientDraft.findMany({
      where: { conversation: { userId: user.id }, projectId: project.id, ticketId: { not: null } },
      orderBy: { updatedAt: "desc" },
      take: 100,
      select: { title: true, description: true, priority: true, category: true, ticket: { select: { key: true, status: true } } },
    }),
  ]);

  const startedAt = Date.now();
  let result;
  try {
    const { categories, ...details } = project;
    result = await runAssistant(
      {
        audience: "client",
        message: parsed.data.message,
        history,
        projects: [{ ...details, categories: categories.map((category) => category.name), canContribute: true, ticketCount: requests.length }],
        tickets: requests.flatMap(({ ticket, ...item }) => ticket ? [{ ...item, key: ticket.key, status: ticket.status, projectId: project.id, assignee: null, comments: [] }] : []),
        notes,
        signal: request.signal,
      },
      { model: createJsonModel(config), search: createWebSearch(config) },
    );
  } catch (error) {
    if (error instanceof AiError) return jsonError(error.message, error.status);
    throw error;
  }
  if (request.signal.aborted) return jsonError("The request was cancelled.", 499);

  const durationMs = Date.now() - startedAt;
  const persisted = await db.$transaction(async (transaction) => {
    const current = conversation
      ? await transaction.workspaceAiConversation.update({ where: { id: conversation.id }, data: { updatedAt: new Date() }, select: { id: true, title: true } })
      : await transaction.workspaceAiConversation.create({ data: { userId: user.id, projectId: project.id, title: parsed.data.message.replace(/\s+/g, " ").slice(0, 80) }, select: { id: true, title: true } });
    const userMessage = await transaction.workspaceAiMessage.create({
      data: { conversationId: current.id, role: "user", content: parsed.data.message, createdAt: new Date(startedAt) },
    });
    const assistantMessage = await transaction.workspaceAiMessage.create({
      data: { conversationId: current.id, role: "assistant", content: result.content, citations: JSON.stringify(result.citations), trust: result.trust },
    });
    await updateClientDraft(transaction, { conversationId: current.id, projectId: project.id, message: parsed.data.message, result });
    await transaction.workspaceAiUsageRecord.create({
      data: { userId: user.id, model: `${config.provider}:${config.model}`, inputTokens: result.usage.inputTokens, outputTokens: result.usage.outputTokens, durationMs },
    });
    await transaction.auditEvent.create({
      data: { actorId: user.id, projectId: project.id, action: "CLIENT_AI_MESSAGE", entity: "workspace_ai_conversation", entityId: current.id, details: JSON.stringify({ model: config.model, blockedClaims: result.blockedClaims }) },
    });
    const draft = await transaction.clientDraft.findUnique({ where: { conversationId: current.id }, ...draftSelect });
    return { conversation: current, userMessage, assistantMessage, draft };
  });

  return Response.json({
    conversation: persisted.conversation,
    messages: [presentForClient(persisted.userMessage), presentForClient(persisted.assistantMessage)],
    draft: persisted.draft,
  }, { status: 201 });
}
