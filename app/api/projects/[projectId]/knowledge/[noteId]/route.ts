import { z } from "zod";
import { findViolations } from "@/lib/ai/guards";
import { canManageProject, getCurrentUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { jsonError, requireSameOrigin } from "@/lib/http";

const noteUpdate = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  content: z.string().trim().min(5).max(30000).optional(),
  archived: z.boolean().optional(),
  clientVisible: z.boolean().optional(),
  status: z.enum(["VERIFIED", "UNVERIFIED"]).optional(),
}).refine((value) => Object.keys(value).length > 0);

export async function PATCH(request: Request, context: { params: Promise<{ projectId: string; noteId: string }> }) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  const { projectId, noteId } = await context.params;
  if (!(await canManageProject(user, projectId))) return jsonError("Project knowledge edit permission required.", 403);
  const parsed = noteUpdate.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Knowledge note update is invalid.", 400);
  const existing = await db.knowledgeNote.findFirst({ where: { id: noteId, projectId }, select: { title: true, content: true } });
  if (!existing) return jsonError("Knowledge note not found.", 404);
  if (!parsed.data.archived) {
    const violations = findViolations(`${parsed.data.title ?? existing.title}\n${parsed.data.content ?? existing.content}`);
    if (violations.length) return jsonError(`This note repeats a claim known to be wrong. ${violations[0].correction}`, 400);
  }
  const note = await db.knowledgeNote.update({ where: { id: noteId }, data: parsed.data });
  await recordAudit({ actorId: user.id, projectId, action: "KNOWLEDGE_NOTE_UPDATED", entity: "knowledge_note", entityId: noteId, details: parsed.data });
  return Response.json({ note });
}
