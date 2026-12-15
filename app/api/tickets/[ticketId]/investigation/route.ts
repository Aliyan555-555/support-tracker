import { z } from "zod";
import { runInvestigation, summarizeStoredReply } from "@/lib/ai/investigation";
import { AiError, createJsonModel, getAiConfig, NOT_CONFIGURED } from "@/lib/ai/provider";
import { redact } from "@/lib/ai/redact";
import { enforceAiQuota } from "@/lib/ai-quota";
import { canAccessProject, getCurrentUser, hasAdminAiAccess } from "@/lib/auth";
import { db } from "@/lib/db";
import { jsonError, requireSameOrigin } from "@/lib/http";

const requestInput = z.object({ message: z.string().trim().min(1).max(12000), consent: z.literal(true) });

export async function GET(_request: Request, context: { params: Promise<{ ticketId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  if (!hasAdminAiAccess(user.role)) return jsonError("Admin-only AI access.", 403);
  const { ticketId } = await context.params;
  const ticket = await db.ticket.findUnique({ where: { id: ticketId }, select: { projectId: true } });
  if (!ticket || !(await canAccessProject(user, ticket.projectId))) return jsonError("Ticket not found.", 404);
  const conversation = await db.aiConversation.findUnique({
    where: { ticketId },
    include: { messages: { orderBy: { createdAt: "desc" }, take: 100 } },
  });
  return Response.json({ messages: conversation?.messages.reverse() ?? [], configured: Boolean(getAiConfig()) });
}

export async function POST(request: Request, context: { params: Promise<{ ticketId: string }> }) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  if (!hasAdminAiAccess(user.role)) return jsonError("Admin-only AI access.", 403);
  const { ticketId } = await context.params;
  const ticket = await db.ticket.findUnique({
    where: { id: ticketId },
    include: {
      project: { select: { name: true, moodleVersion: true } },
      comments: { orderBy: { createdAt: "desc" }, take: 10, include: { author: { select: { name: true } } } },
    },
  });
  if (!ticket || !(await canAccessProject(user, ticket.projectId))) return jsonError("Ticket not found.", 404);
  const parsed = requestInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Confirm the external AI data notice and enter an investigation message (up to 12,000 characters).", 400);
  const config = getAiConfig();
  if (!config) return jsonError(NOT_CONFIGURED, 503);
  const limited = await enforceAiQuota(user.id);
  if (limited) return limited;

  const conversation = await db.aiConversation.upsert({ where: { ticketId }, create: { ticketId }, update: {}, select: { id: true } });
  const [previous, notes] = await Promise.all([
    db.aiMessage.findMany({ where: { conversationId: conversation.id }, orderBy: { createdAt: "desc" }, take: 6 }),
    db.knowledgeNote.findMany({ where: { projectId: ticket.projectId, archived: false }, take: 200 }),
  ]);

  const startedAt = Date.now();
  let output;
  try {
    output = await runInvestigation(
      {
        message: parsed.data.message,
        history: previous.reverse().map((message) => ({
          role: message.role === "assistant" ? ("assistant" as const) : ("user" as const),
          content: redact(message.role === "assistant" ? summarizeStoredReply(message.content) : message.content.slice(0, 1200)),
        })),
        ticket: {
          key: ticket.key, title: ticket.title, description: ticket.description, status: ticket.status, priority: ticket.priority,
          projectName: ticket.project.name, moodleVersion: ticket.project.moodleVersion,
          comments: ticket.comments.map((comment) => ({ author: comment.author.name, body: comment.body })),
        },
        notes,
        signal: request.signal,
      },
      { model: createJsonModel(config) },
    );
  } catch (error) {
    if (error instanceof AiError) return jsonError(error.message, error.status);
    throw error;
  }
  if (request.signal.aborted) return jsonError("The request was cancelled.", 499);

  const durationMs = Date.now() - startedAt;
  const persisted = await db.$transaction(async (transaction) => {
    const userMessage = await transaction.aiMessage.create({
      data: { conversationId: conversation.id, authorId: user.id, role: "user", content: parsed.data.message, createdAt: new Date(startedAt) },
    });
    const assistantMessage = await transaction.aiMessage.create({
      data: { conversationId: conversation.id, role: "assistant", content: JSON.stringify(output.result), evidence: JSON.stringify(output.result.citations) },
    });
    await transaction.aiUsageRecord.create({
      data: { ticketId, userId: user.id, model: `${config.provider}:${config.model}`, inputTokens: output.usage.inputTokens, outputTokens: output.usage.outputTokens, durationMs },
    });
    await transaction.auditEvent.create({
      data: { actorId: user.id, projectId: ticket.projectId, action: "AI_INVESTIGATION_MESSAGE", entity: "ticket", entityId: ticketId, details: JSON.stringify({ model: config.model, trust: output.result.trust, citationCount: output.result.citations.length }) },
    });
    return { userMessage, assistantMessage };
  });
  return Response.json({ messages: [persisted.userMessage, persisted.assistantMessage] }, { status: 201 });
}
