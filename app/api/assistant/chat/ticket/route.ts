import { z } from "zod";
import { canAccessProject, canContributeToProject, getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { jsonError, requireSameOrigin } from "@/lib/http";
import { createTicketInTransaction } from "@/lib/tickets";

const requestInput = z.object({
  conversationId: z.string().cuid(),
  assistantMessageId: z.string().cuid(),
});

const ticketDraftSchema = z.object({
  projectId: z.string().min(1),
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().min(1).max(20000),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]),
  category: z.string().trim().max(80).nullable(),
  projectName: z.string(),
  projectKey: z.string(),
});

class TicketAlreadyCreatedError extends Error {}

function createdTicketResponse(id: string, key: string, status = 200) {
  return Response.json({ ticket: { id, key } }, { status });
}

export async function POST(request: Request) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  const parsed = requestInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Select a valid AI ticket draft.", 400);

  const assistantMessage = await db.workspaceAiMessage.findFirst({
    where: {
      id: parsed.data.assistantMessageId,
      conversationId: parsed.data.conversationId,
      role: "assistant",
      conversation: { is: { userId: user.id, deletedAt: null } },
    },
    select: { id: true, ticketDraft: true, createdTicketId: true, createdTicketKey: true },
  });
  if (!assistantMessage) return jsonError("Ticket draft not found.", 404);
  if (assistantMessage.createdTicketId && assistantMessage.createdTicketKey) {
    return createdTicketResponse(assistantMessage.createdTicketId, assistantMessage.createdTicketKey);
  }
  if (!assistantMessage.ticketDraft) return jsonError("This assistant message has no ticket draft.", 409);

  let savedDraft: unknown;
  try {
    savedDraft = JSON.parse(assistantMessage.ticketDraft);
  } catch {
    return jsonError("The saved ticket draft is invalid. Ask the assistant to prepare it again.", 409);
  }
  const draft = ticketDraftSchema.safeParse(savedDraft);
  if (!draft.success) return jsonError("The saved ticket draft is invalid. Ask the assistant to prepare it again.", 409);
  if (!(await canAccessProject(user, draft.data.projectId))) return jsonError("Project not found.", 404);
  if (!(await canContributeToProject(user, draft.data.projectId))) return jsonError("This project is read-only for your account.", 403);

  const project = await db.project.findFirst({
    where: { id: draft.data.projectId, archived: false },
    select: { id: true, categories: { select: { name: true } } },
  });
  if (!project) return jsonError("Archived projects cannot receive new tickets.", 409);
  if (draft.data.category && !project.categories.some((category) => category.name === draft.data.category)) {
    return jsonError("The draft category is no longer available. Ask the assistant to prepare the ticket again.", 409);
  }

  try {
    const result = await db.$transaction(async (transaction) => {
      const currentMessage = await transaction.workspaceAiMessage.findUnique({
        where: { id: assistantMessage.id },
        select: { createdTicketId: true, createdTicketKey: true },
      });
      if (currentMessage?.createdTicketId && currentMessage.createdTicketKey) {
        return { id: currentMessage.createdTicketId, key: currentMessage.createdTicketKey, created: false };
      }

      const ticket = await createTicketInTransaction(transaction, {
        projectId: draft.data.projectId,
        title: draft.data.title,
        description: draft.data.description,
        priority: draft.data.priority,
        category: draft.data.category,
        assigneeId: null,
        reporterId: user.id,
      });
      const updated = await transaction.workspaceAiMessage.updateMany({
        where: { id: assistantMessage.id, createdTicketId: null },
        data: { createdTicketId: ticket.id, createdTicketKey: ticket.key },
      });
      if (updated.count !== 1) throw new TicketAlreadyCreatedError();
      return { id: ticket.id, key: ticket.key, created: true };
    });
    return createdTicketResponse(result.id, result.key, result.created ? 201 : 200);
  } catch (error) {
    if (!(error instanceof TicketAlreadyCreatedError)) throw error;
    const currentMessage = await db.workspaceAiMessage.findUnique({
      where: { id: assistantMessage.id },
      select: { createdTicketId: true, createdTicketKey: true },
    });
    if (!currentMessage?.createdTicketId || !currentMessage.createdTicketKey) throw error;
    return createdTicketResponse(currentMessage.createdTicketId, currentMessage.createdTicketKey);
  }
}
