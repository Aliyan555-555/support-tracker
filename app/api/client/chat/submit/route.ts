import { z } from "zod";
import { loadClient } from "@/lib/client-access";
import { openClientTicket } from "@/lib/client-draft";
import { db } from "@/lib/db";
import { jsonError, requireSameOrigin } from "@/lib/http";

const input = z.object({ conversationId: z.string().cuid() });

/** The client presses "Open ticket": a real ticket is created from the chat, whether or not the assistant summarised it. */
export async function POST(request: Request) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const client = await loadClient();
  if ("error" in client) return client.error;
  const { user, project } = client;
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Open a chat first.", 400);

  const conversation = await db.workspaceAiConversation.findFirst({
    where: { id: parsed.data.conversationId, userId: user.id, projectId: project.id, deletedAt: null },
    select: { id: true },
  });
  if (!conversation) return jsonError("Conversation not found.", 404);

  const ticket = await db.$transaction((transaction) => openClientTicket(transaction, { conversationId: conversation.id, userId: user.id, project }));
  if (!ticket) return jsonError("Describe your problem in the chat first.", 400);
  return Response.json({ draft: { status: "APPROVED", title: ticket.key, ticket: { key: ticket.key, status: ticket.status } } }, { status: 201 });
}
