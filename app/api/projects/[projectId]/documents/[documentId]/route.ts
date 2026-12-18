import { z } from "zod";
import { loadFile, removeFile } from "@/lib/attachment-store";
import { recordAudit } from "@/lib/audit";
import { canAccessProject, canManageProject, getCurrentUser, isStaff } from "@/lib/auth";
import { db } from "@/lib/db";
import { jsonError, requireSameOrigin } from "@/lib/http";
import { documentSelect } from "@/lib/document-select";

type Context = { params: Promise<{ projectId: string; documentId: string }> };

export async function GET(_request: Request, context: Context) {
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  const { projectId, documentId } = await context.params;
  if (!isStaff(user) || !(await canAccessProject(user, projectId))) return jsonError("Document not found.", 404);
  const document = await db.projectDocument.findFirst({ where: { id: documentId, projectId } });
  if (!document) return jsonError("Document not found.", 404);
  const bytes = await loadFile(document.storageKey).catch(() => null);
  if (!bytes) return jsonError("The stored file is missing.", 410);
  return new Response(new Uint8Array(bytes), {
    headers: {
      "content-type": document.mimeType,
      "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(document.fileName)}`,
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
      "cache-control": "private, no-store",
    },
  });
}

const update = z.object({ clientVisible: z.boolean() });

export async function PATCH(request: Request, context: Context) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  const { projectId, documentId } = await context.params;
  if (!(await canManageProject(user, projectId))) return jsonError("Project knowledge edit permission required.", 403);
  const parsed = update.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Document update is invalid.", 400);
  if (!(await db.projectDocument.findFirst({ where: { id: documentId, projectId }, select: { id: true } }))) return jsonError("Document not found.", 404);
  await db.$transaction([
    db.projectDocument.update({ where: { id: documentId }, data: parsed.data }),
    db.knowledgeNote.updateMany({ where: { documentId }, data: parsed.data }),
  ]);
  await recordAudit({ actorId: user.id, projectId, action: "DOCUMENT_UPDATED", entity: "project_document", entityId: documentId, details: parsed.data });
  const document = await db.projectDocument.findUniqueOrThrow({ where: { id: documentId }, select: documentSelect });
  return Response.json({ document });
}

export async function DELETE(request: Request, context: Context) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  const { projectId, documentId } = await context.params;
  if (!(await canManageProject(user, projectId))) return jsonError("Project knowledge edit permission required.", 403);
  const document = await db.projectDocument.findFirst({ where: { id: documentId, projectId } });
  if (!document) return jsonError("Document not found.", 404);
  // Parts are removed with it (cascade), so the AI stops using this document at once.
  await db.projectDocument.delete({ where: { id: documentId } });
  await removeFile(document.storageKey);
  await recordAudit({ actorId: user.id, projectId, action: "DOCUMENT_DELETED", entity: "project_document", entityId: documentId, details: { fileName: document.fileName } });
  return Response.json({ deleted: true });
}
