import { presentMessage } from "@/lib/ai/stored";
import { recordAudit } from "@/lib/audit";
import { loadChatAdmin, visibleOwners } from "@/lib/chat-oversight";
import { db } from "@/lib/db";
import { jsonError } from "@/lib/http";

export async function GET(_request: Request, context: { params: Promise<{ conversationId: string }> }) {
  const admin = await loadChatAdmin();
  if ("error" in admin) return admin.error;
  const { conversationId } = await context.params;
  const chat = await db.workspaceAiConversation.findFirst({
    where: { id: conversationId, ...visibleOwners(admin.user) },
    include: {
      user: { select: { id: true, name: true, email: true, role: true } },
      project: { select: { id: true, name: true, key: true, categories: { select: { name: true } } } },
      draft: { include: { ticket: { select: { id: true, key: true } } } },
      messages: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!chat) return jsonError("Conversation not found.", 404);
  if (chat.userId !== admin.user.id) {
    await recordAudit({ actorId: admin.user.id, projectId: chat.projectId ?? undefined, action: "CHAT_HISTORY_VIEWED", entity: "workspace_ai_conversation", entityId: chat.id, details: { ownerId: chat.userId } });
  }
  const { messages, ...rest } = chat;
  if (rest.draft?.status === "COLLECTING") rest.draft = null;
  return Response.json({ chat: rest, messages: messages.map(presentMessage) });
}
