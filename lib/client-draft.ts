import type { Prisma } from "@prisma/client";
import type { AssistantResult } from "@/lib/ai/assistant";
import { redact } from "@/lib/ai/redact";
import { limitText } from "@/lib/ai/retrieval";

type Turn = { conversationId: string; projectId: string; message: string; result: Pick<AssistantResult, "inScope" | "smallTalk" | "ticketDraft"> };

/**
 * Keeps one draft ticket per client chat. The assistant's draft wins; until it writes one,
 * the client's own words are collected so that admins still see every request.
 */
export async function updateClientDraft(transaction: Prisma.TransactionClient, { conversationId, projectId, message, result }: Turn) {
  if (!result.inScope) return;
  const existing = await transaction.clientDraft.findUnique({ where: { conversationId } });
  // Once an admin has decided, later messages do not change what was decided.
  if (existing && existing.status !== "PENDING") return;

  const ai = result.ticketDraft;
  if (ai) {
    const data = { title: ai.title, description: ai.description, priority: ai.priority, category: ai.category, aiWritten: true };
    await transaction.clientDraft.upsert({ where: { conversationId }, create: { conversationId, projectId, ...data }, update: data });
    return;
  }
  if (result.smallTalk) return;

  const text = redact(message);
  if (!existing) {
    const title = limitText(text.replace(/\s+/g, " "), 80);
    await transaction.clientDraft.create({
      data: { conversationId, projectId, title: title.length >= 3 ? title : "Client request", description: text },
    });
  } else if (!existing.aiWritten) {
    await transaction.clientDraft.update({ where: { conversationId }, data: { description: `${existing.description}\n\n${text}`.slice(0, 20000) } });
  }
}
