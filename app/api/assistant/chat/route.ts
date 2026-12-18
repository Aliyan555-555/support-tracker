import { z } from "zod";
import { runAssistant } from "@/lib/ai/assistant";
import { AiError, createJsonModel, getAiConfig, NOT_CONFIGURED } from "@/lib/ai/provider";
import { createWebSearch } from "@/lib/ai/search";
import { presentMessage } from "@/lib/ai/stored";
import { enforceAiQuota } from "@/lib/ai-quota";
import { getCurrentUser, type AuthUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { jsonError, requireSameOrigin } from "@/lib/http";

const requestInput = z.object({
  message: z.string().trim().min(1).max(12000),
  conversationId: z.string().cuid().optional(),
  consent: z.literal(true),
});

async function accessibleProjects(user: AuthUser) {
  const projects = await db.project.findMany({
    where: { archived: false, ...(user.role === "SUPER_ADMIN" ? {} : { members: { some: { userId: user.id } } }) },
    orderBy: { name: "asc" },
    select: {
      id: true, name: true, key: true, description: true, moodleVersion: true,
      categories: { select: { name: true } },
      members: { where: { userId: user.id }, select: { role: true } },
      _count: { select: { tickets: true } },
    },
  });
  return projects.map(({ members, categories, _count, ...project }) => ({
    ...project,
    categories: categories.map((category) => category.name),
    ticketCount: _count.tickets,
    canContribute: user.role !== "VIEWER" && (user.role === "SUPER_ADMIN" || members.some((member) => member.role !== "VIEWER")),
  }));
}

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);

  const conversationId = new URL(request.url).searchParams.get("conversationId");
  if (conversationId) {
    const conversation = await db.workspaceAiConversation.findFirst({
      where: { id: conversationId, userId: user.id, deletedAt: null },
      include: { messages: { orderBy: { createdAt: "desc" }, take: 100 } },
    });
    if (!conversation) return jsonError("Conversation not found.", 404);
    return Response.json({
      conversation: { id: conversation.id, title: conversation.title, updatedAt: conversation.updatedAt },
      messages: conversation.messages.reverse().map(presentMessage),
    });
  }

  const [conversations, projects] = await Promise.all([
    db.workspaceAiConversation.findMany({
      where: { userId: user.id, deletedAt: null },
      orderBy: { updatedAt: "desc" },
      take: 50,
      select: { id: true, title: true, updatedAt: true, messages: { orderBy: { createdAt: "desc" }, take: 1, select: { content: true } } },
    }),
    accessibleProjects(user),
  ]);
  return Response.json({
    conversations: conversations.map(({ messages, ...conversation }) => ({ ...conversation, preview: messages[0]?.content.slice(0, 120) ?? "" })),
    projects: projects.map(({ id, name, key, canContribute }) => ({ id, name, key, canContribute })),
    configured: Boolean(getAiConfig()),
  });
}

export async function DELETE(request: Request) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  const conversationId = z.string().cuid().safeParse(new URL(request.url).searchParams.get("conversationId"));
  if (!conversationId.success) return jsonError("A valid conversation id is required.", 400);
  // Hidden from the owner only: admins keep a complete history.
  const deleted = await db.workspaceAiConversation.updateMany({ where: { id: conversationId.data, userId: user.id, deletedAt: null }, data: { deletedAt: new Date() } });
  if (deleted.count === 0) return jsonError("Conversation not found.", 404);
  return Response.json({ deleted: true });
}

export async function POST(request: Request) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  const parsed = requestInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Confirm the AI data notice and enter a message (up to 12,000 characters).", 400);
  const config = getAiConfig();
  if (!config) return jsonError(NOT_CONFIGURED, 503);

  const projects = await accessibleProjects(user);
  if (projects.length === 0) return jsonError("You do not currently have access to any active projects.", 403);

  let conversation: { id: string; title: string } | null = null;
  let history: { role: string; content: string; warning: string | null }[] = [];
  if (parsed.data.conversationId) {
    conversation = await db.workspaceAiConversation.findFirst({
      where: { id: parsed.data.conversationId, userId: user.id, deletedAt: null },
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

  const projectIds = projects.map((project) => project.id);
  const [tickets, notes] = await Promise.all([
    db.ticket.findMany({
      where: { projectId: { in: projectIds } },
      orderBy: { updatedAt: "desc" },
      take: 400,
      select: {
        key: true, projectId: true, title: true, description: true, status: true, priority: true, category: true,
        assignee: { select: { name: true } },
        comments: { orderBy: { createdAt: "desc" }, take: 3, select: { body: true, author: { select: { name: true } } } },
      },
    }),
    db.knowledgeNote.findMany({
      where: { projectId: { in: projectIds }, archived: false },
      orderBy: { updatedAt: "desc" },
      take: 1500,
      select: { id: true, projectId: true, title: true, content: true, status: true },
    }),
  ]);

  const startedAt = Date.now();
  let result;
  try {
    result = await runAssistant(
      {
        message: parsed.data.message,
        history,
        projects,
        tickets: tickets.map(({ assignee, comments, ...ticket }) => ({
          ...ticket,
          assignee: assignee?.name ?? null,
          comments: comments.map((comment) => ({ author: comment.author.name, body: comment.body })),
        })),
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
      : await transaction.workspaceAiConversation.create({ data: { userId: user.id, title: parsed.data.message.replace(/\s+/g, " ").slice(0, 80) }, select: { id: true, title: true } });
    const askedAt = new Date(startedAt);
    const userMessage = await transaction.workspaceAiMessage.create({
      data: { conversationId: current.id, role: "user", content: parsed.data.message, createdAt: askedAt },
    });
    const assistantMessage = await transaction.workspaceAiMessage.create({
      data: {
        conversationId: current.id,
        role: "assistant",
        content: result.content,
        citations: JSON.stringify(result.citations),
        trust: result.trust,
        ticketDraft: result.ticketDraft ? JSON.stringify(result.ticketDraft) : null,
        memoryDraft: result.memoryDraft ? JSON.stringify(result.memoryDraft) : null,
      },
    });
    await transaction.workspaceAiUsageRecord.create({
      data: { userId: user.id, model: `${config.provider}:${config.model}`, inputTokens: result.usage.inputTokens, outputTokens: result.usage.outputTokens, durationMs },
    });
    await transaction.auditEvent.create({
      data: {
        actorId: user.id,
        action: "WORKSPACE_AI_MESSAGE",
        entity: "workspace_ai_conversation",
        entityId: current.id,
        details: JSON.stringify({ model: config.model, trust: result.trust, citationCount: result.citations.length, blockedClaims: result.blockedClaims }),
      },
    });
    return { conversation: current, userMessage, assistantMessage };
  });

  return Response.json({
    conversation: persisted.conversation,
    messages: [presentMessage(persisted.userMessage), presentMessage(persisted.assistantMessage)],
  }, { status: 201 });
}
