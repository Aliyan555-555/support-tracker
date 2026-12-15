import { z } from "zod";
import { findViolations } from "@/lib/ai/guards";
import { readMemoryDraft } from "@/lib/ai/stored";
import { canContributeToProject, getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { jsonError, requireSameOrigin } from "@/lib/http";

const requestInput = z.object({ conversationId: z.string().cuid(), assistantMessageId: z.string().cuid() });

/** Saves a project memory only after the user has reviewed and confirmed the draft. */
export async function POST(request: Request) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  const parsed = requestInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Select a valid memory draft.", 400);

  const message = await db.workspaceAiMessage.findFirst({
    where: { id: parsed.data.assistantMessageId, conversationId: parsed.data.conversationId, role: "assistant", conversation: { is: { userId: user.id, deletedAt: null } } },
    select: { id: true, memoryDraft: true, memoryNoteId: true, warning: true },
  });
  if (!message) return jsonError("Memory draft not found.", 404);
  if (message.memoryNoteId) return Response.json({ saved: true });
  const draft = readMemoryDraft(message.memoryDraft);
  if (!draft) return jsonError("This assistant message has no memory draft.", 409);
  if (message.warning || findViolations(`${draft.title}\n${draft.content}`).length) {
    return jsonError("This memory repeats a claim known to be wrong and cannot be saved.", 409);
  }
  if (!(await canContributeToProject(user, draft.projectId))) return jsonError("This project is read-only for your account.", 403);
  const project = await db.project.findFirst({ where: { id: draft.projectId, archived: false }, select: { id: true } });
  if (!project) return jsonError("Archived projects cannot receive new memories.", 409);

  await db.$transaction(async (transaction) => {
    const note = await transaction.knowledgeNote.create({
      data: { projectId: draft.projectId, title: draft.title, content: draft.content, source: "AI", status: "UNVERIFIED" },
      select: { id: true },
    });
    const claimed = await transaction.workspaceAiMessage.updateMany({ where: { id: message.id, memoryNoteId: null }, data: { memoryNoteId: note.id } });
    if (claimed.count !== 1) throw new Error("Memory draft was already saved.");
    await transaction.auditEvent.create({
      data: { actorId: user.id, projectId: draft.projectId, action: "PROJECT_MEMORY_CREATED", entity: "knowledge_note", entityId: note.id, details: JSON.stringify({ source: "SupportMate", status: "UNVERIFIED" }) },
    });
  });
  return Response.json({ saved: true }, { status: 201 });
}
