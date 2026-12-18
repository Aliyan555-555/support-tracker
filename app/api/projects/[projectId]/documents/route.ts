import { findViolations } from "@/lib/ai/guards";
import { removeFile, saveFile } from "@/lib/attachment-store";
import { recordAudit } from "@/lib/audit";
import { canAccessProject, canManageProject, getCurrentUser, isStaff } from "@/lib/auth";
import { db } from "@/lib/db";
import { checkDocument, extractDocumentText, MAX_DOCUMENT_BYTES, MAX_DOCUMENT_CHARS, MAX_DOCUMENTS_PER_PROJECT, splitIntoParts } from "@/lib/document-text";
import { jsonError, requireSameOrigin } from "@/lib/http";
import { documentSelect } from "@/lib/document-select";

type Context = { params: Promise<{ projectId: string }> };

export async function GET(_request: Request, context: Context) {
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  const { projectId } = await context.params;
  if (!isStaff(user) || !(await canAccessProject(user, projectId))) return jsonError("Project not found.", 404);
  const documents = await db.projectDocument.findMany({ where: { projectId }, orderBy: { createdAt: "desc" }, select: documentSelect });
  return Response.json({ documents });
}

export async function POST(request: Request, context: Context) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  const { projectId } = await context.params;
  if (!(await canManageProject(user, projectId))) return jsonError("Project knowledge edit permission required.", 403);
  const declared = Number(request.headers.get("content-length"));
  if (!declared || declared > MAX_DOCUMENT_BYTES + 100_000) return jsonError("Documents must be 10 MB or smaller.", 413);
  const file = (await request.formData().catch(() => null))?.get("file");
  if (!(file instanceof File)) return jsonError("Choose a PDF or Word file to upload.", 400);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const checked = checkDocument(file.name, bytes);
  if (!checked.ok) return jsonError(checked.error, 400);
  if ((await db.projectDocument.count({ where: { projectId } })) >= MAX_DOCUMENTS_PER_PROJECT) {
    return jsonError(`This project already has the maximum of ${MAX_DOCUMENTS_PER_PROJECT} documents. Delete one first.`, 409);
  }

  let text: string;
  try {
    text = await extractDocumentText(checked.extension, bytes);
  } catch {
    return jsonError("The text could not be read from this file. It may be damaged or password protected.", 422);
  }
  if (text.length < 20) return jsonError("No readable text was found. Scanned documents (images only) are not supported yet.", 422);
  const truncated = text.length > MAX_DOCUMENT_CHARS;
  const parts = splitIntoParts(truncated ? text.slice(0, MAX_DOCUMENT_CHARS) : text);

  const storageKey = await saveFile(bytes);
  try {
    const document = await db.$transaction(async (transaction) => {
      const created = await transaction.projectDocument.create({
        data: { projectId, uploaderId: user.id, fileName: checked.fileName, mimeType: checked.mimeType, size: bytes.length, storageKey, charCount: text.length, truncated },
        select: { id: true },
      });
      await transaction.knowledgeNote.createMany({
        data: parts.map((content, index) => ({
          projectId,
          documentId: created.id,
          title: `${checked.fileName} (part ${index + 1} of ${parts.length})`.slice(0, 160),
          content,
          source: "DOCUMENT",
          // A part that repeats a known-wrong claim is kept but never trusted as verified.
          status: findViolations(content).length ? "UNVERIFIED" : "VERIFIED",
        })),
      });
      return transaction.projectDocument.findUniqueOrThrow({ where: { id: created.id }, select: documentSelect });
    });
    await recordAudit({ actorId: user.id, projectId, action: "DOCUMENT_UPLOADED", entity: "project_document", entityId: document.id, details: { fileName: checked.fileName, parts: parts.length } });
    return Response.json({ document }, { status: 201 });
  } catch (error) {
    await removeFile(storageKey);
    throw error;
  }
}
