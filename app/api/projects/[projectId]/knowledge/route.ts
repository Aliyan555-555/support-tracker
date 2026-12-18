import { z } from "zod";
import { findViolations } from "@/lib/ai/guards";
import { canManageProject, canAccessProject, getCurrentUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { jsonError, requireSameOrigin } from "@/lib/http";

const noteInput = z.object({
  title: z.string().trim().min(2).max(160),
  content: z.string().trim().min(5).max(30000),
});

export async function GET(_request: Request, context: { params: Promise<{ projectId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  const { projectId } = await context.params;
  if (!(await canAccessProject(user, projectId))) return jsonError("Project not found.", 404);
  const notes = await db.knowledgeNote.findMany({
    where: { projectId, archived: false, documentId: null },
    orderBy: { updatedAt: "desc" },
  });
  return Response.json({ notes });
}

export async function POST(request: Request, context: { params: Promise<{ projectId: string }> }) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  const { projectId } = await context.params;
  if (!(await canManageProject(user, projectId))) return jsonError("Project knowledge edit permission required.", 403);
  const parsed = noteInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Knowledge note needs a title and at least five characters of content.", 400);
  const violations = findViolations(`${parsed.data.title}\n${parsed.data.content}`);
  if (violations.length) return jsonError(`This note repeats a claim known to be wrong. ${violations[0].correction}`, 400);
  const note = await db.knowledgeNote.create({ data: { projectId, ...parsed.data } });
  await recordAudit({ actorId: user.id, projectId, action: "KNOWLEDGE_NOTE_CREATED", entity: "knowledge_note", entityId: note.id });
  return Response.json({ note }, { status: 201 });
}
