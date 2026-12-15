import type { Prisma } from "@prisma/client";
import type { AssistantResult } from "@/lib/ai/assistant";
import { redact } from "@/lib/ai/redact";
import { limitText } from "@/lib/ai/retrieval";
import { notify, projectStaffIds } from "@/lib/notify";
import { createTicketInTransaction } from "@/lib/tickets";

type Turn = { conversationId: string; projectId: string; message: string; result: Pick<AssistantResult, "inScope" | "smallTalk" | "ticketDraft"> };

/** The status of a client's notes while the chat has not become a ticket yet. Admins never see these. */
export const COLLECTING = "COLLECTING";

/**
 * Keeps the assistant's latest summary of the client's problem, quietly, so that opening a
 * ticket later uses it. Nothing here reaches the support team; only an opened ticket does.
 */
export async function updateClientDraft(transaction: Prisma.TransactionClient, { conversationId, projectId, result }: Turn) {
  const ai = result.ticketDraft;
  if (!result.inScope || !ai) return;
  const existing = await transaction.clientDraft.findUnique({ where: { conversationId } });
  // Once a ticket exists, or an admin has decided, later messages do not change it.
  if (existing && existing.status !== COLLECTING) return;
  const data = { title: ai.title, description: ai.description, priority: ai.priority, category: ai.category, aiWritten: true };
  await transaction.clientDraft.upsert({ where: { conversationId }, create: { conversationId, projectId, status: COLLECTING, ...data }, update: data });
}

/** The client asking the assistant to open, raise or log a ticket (English or Roman Urdu). */
export const OPEN_TICKET_REQUEST = /\b(ti[ck]+et|tkt)\b[^.!?\n]{0,40}\b(open|raise|create|add|log|submit|send|bana|banao|bana\s?do|kar\s?do|kholo|khol|dal|daal)\b|\b(open|raise|create|add|log|submit|bana|banao|kholo|khol)\b[^.!?\n]{0,40}\b(ti[ck]+et|tkt)\b/i;

/**
 * Opens a real ticket from a client chat. The ticket is reported by the client and starts
 * unassigned. Calling it again for the same chat returns the same ticket.
 */
export async function openClientTicket(
  transaction: Prisma.TransactionClient,
  { conversationId, userId, project }: { conversationId: string; userId: string; project: { id: string; categories: { name: string }[] } },
) {
  const existing = await transaction.clientDraft.findUnique({ where: { conversationId } });
  if (existing?.ticketId) return transaction.ticket.findUniqueOrThrow({ where: { id: existing.ticketId }, select: { id: true, key: true, status: true } });
  if (existing && existing.status !== COLLECTING && existing.status !== "PENDING") return null; // an admin dismissed it

  const messages = await transaction.workspaceAiMessage.findMany({
    where: { conversationId, role: "user" }, orderBy: { createdAt: "asc" }, take: 20, select: { content: true },
  });
  // Drop bare "please open a ticket" messages so the ticket keeps only the problem itself.
  const problem = messages.map((message) => message.content).filter((content) => !(OPEN_TICKET_REQUEST.test(content) && content.length < 60));
  const text = redact((problem.length ? problem : messages.map((message) => message.content)).join("\n\n")).slice(0, 20000);
  if (!text.trim()) return null;

  const title = existing?.aiWritten ? existing.title : limitText(text.replace(/\s+/g, " "), 80);
  const category = existing?.category && project.categories.some((item) => item.name === existing.category) ? existing.category : null;
  const ticket = await createTicketInTransaction(transaction, {
    projectId: project.id,
    title: title.length >= 3 ? title : "Client request",
    description: existing?.aiWritten ? existing.description : text,
    priority: (existing?.priority as "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" | undefined) ?? "MEDIUM",
    category,
    assigneeId: null,
    reporterId: userId,
  });
  const link = { status: "APPROVED", ticketId: ticket.id, title: ticket.title, description: existing?.aiWritten ? existing.description : text };
  await transaction.clientDraft.upsert({
    where: { conversationId },
    create: { conversationId, projectId: project.id, priority: ticket.priority, ...link },
    update: link,
  });
  await notify(transaction, await projectStaffIds(transaction, project.id), {
    kind: "TICKET_FROM_CLIENT", title: `New ticket from a client: ${ticket.key}`, body: ticket.title, ticketId: ticket.id, projectId: project.id,
  });
  return { id: ticket.id, key: ticket.key, status: ticket.status };
}

/** The client says the problem is solved, or asks to close the ticket (English or Roman Urdu). */
const RESOLVED_CLAIM = /\b(resolved?|solved|fixed|working now|close (it|this|ticket)|close\s?(kar|karo|kardo|kr)|(hal|theek|thik|sahi|solve|resolve|fix)\s?(ho|hogya|hogaya)|ho\s?(gaya|gya)|hogaya|hogya|masla\s(hal|khatam)|band\s?(kar|karo|kardo))\b/i;
const NEGATED = /\b(not|isn'?t|didn'?t|doesn'?t|still|nahi|nhi|nai|abhi\s?tak|phir)\b|\?/i;

/** True for a short message that clearly reports the problem as solved. */
export const claimsResolved = (message: string) => message.length <= 200 && RESOLVED_CLAIM.test(message) && !NEGATED.test(message);

/**
 * Tells the support team the client considers the ticket resolved. The ticket's status stays
 * with the team, who confirm and close it. Returns null when the chat has no open ticket.
 */
export async function requestClientResolution(transaction: Prisma.TransactionClient, { conversationId, userId }: { conversationId: string; userId: string }) {
  const draft = await transaction.clientDraft.findUnique({
    where: { conversationId },
    select: { id: true, projectId: true, resolveRequestedAt: true, ticket: { select: { id: true, key: true, title: true, status: true } } },
  });
  const ticket = draft?.ticket;
  if (!draft || !ticket || ["RESOLVED", "CLOSED"].includes(ticket.status)) return null;
  const first = !draft.resolveRequestedAt;
  if (first) {
    await transaction.clientDraft.update({ where: { id: draft.id }, data: { resolveRequestedAt: new Date() } });
    await transaction.ticketEvent.create({ data: { ticketId: ticket.id, actorId: userId, action: "CLIENT_RESOLVE_REQUEST", details: "{}" } });
    await notify(transaction, await projectStaffIds(transaction, draft.projectId), {
      kind: "CLIENT_RESOLVED", title: `Client says ${ticket.key} is resolved`, body: `${ticket.title}. Please confirm and close it.`, ticketId: ticket.id, projectId: draft.projectId,
    });
  }
  return { key: ticket.key, first };
}
