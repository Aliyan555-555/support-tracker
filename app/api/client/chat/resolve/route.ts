import { z } from "zod";
import { loadClient } from "@/lib/client-access";
import { requestClientResolution } from "@/lib/client-draft";
import { db } from "@/lib/db";
import { jsonError, requireSameOrigin } from "@/lib/http";

const input = z.object({ conversationId: z.string().cuid() });

/** The client presses "Problem solved": the support team is notified and confirms the closure. */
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
  const resolution = await db.$transaction((transaction) => requestClientResolution(transaction, { conversationId: conversation.id, userId: user.id }));
  if (!resolution) return jsonError("This chat has no open ticket.", 409);
  return Response.json({ ok: true, key: resolution.key });
}
