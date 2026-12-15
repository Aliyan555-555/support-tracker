import { checkAttachment, MAX_ATTACHMENT_BYTES } from "@/lib/attachment-rules";
import { removeFile, saveFile } from "@/lib/attachment-store";
import { canContributeToProject } from "@/lib/auth";
import { db } from "@/lib/db";
import { jsonError, requireSameOrigin } from "@/lib/http";
import { loadTicketForUser } from "@/lib/ticket-access";

const select = { id: true, fileName: true, mimeType: true, size: true, createdAt: true, uploader: { select: { id: true, name: true } } } as const;

export async function GET(_request: Request, context: { params: Promise<{ ticketId: string }> }) {
  const access = await loadTicketForUser((await context.params).ticketId);
  if ("error" in access) return access.error;
  const attachments = await db.attachment.findMany({ where: { ticketId: access.ticket.id }, orderBy: { createdAt: "desc" }, select });
  return Response.json({ attachments });
}

export async function POST(request: Request, context: { params: Promise<{ ticketId: string }> }) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const access = await loadTicketForUser((await context.params).ticketId);
  if ("error" in access) return access.error;
  const { user, ticket } = access;
  if (!(await canContributeToProject(user, ticket.projectId))) return jsonError("This project is read-only for your account.", 403);
  const declared = Number(request.headers.get("content-length"));
  if (!declared || declared > MAX_ATTACHMENT_BYTES + 100_000) return jsonError("Files must be 10 MB or smaller.", 413);
  const file = (await request.formData().catch(() => null))?.get("file");
  if (!(file instanceof File)) return jsonError("Choose a file to upload.", 400);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const checked = checkAttachment(file.name, bytes);
  if (!checked.ok) return jsonError(checked.error, 400);
  if ((await db.attachment.count({ where: { ticketId: ticket.id } })) >= 30) return jsonError("This ticket already has the maximum of 30 files.", 409);

  const storageKey = await saveFile(bytes);
  try {
    const attachment = await db.$transaction(async (transaction) => {
      const created = await transaction.attachment.create({
        data: { ticketId: ticket.id, uploaderId: user.id, fileName: checked.fileName, mimeType: checked.mimeType, size: bytes.length, storageKey },
        select,
      });
      await transaction.ticket.update({ where: { id: ticket.id }, data: { updatedAt: new Date() } });
      await transaction.ticketEvent.create({ data: { ticketId: ticket.id, actorId: user.id, action: "ATTACHMENT_ADDED", details: JSON.stringify({ fileName: checked.fileName }) } });
      await transaction.auditEvent.create({ data: { actorId: user.id, projectId: ticket.projectId, action: "ATTACHMENT_ADDED", entity: "ticket", entityId: ticket.id } });
      return created;
    });
    return Response.json({ attachment }, { status: 201 });
  } catch (error) {
    await removeFile(storageKey);
    throw error;
  }
}
