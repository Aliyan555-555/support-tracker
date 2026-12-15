import { loadFile, removeFile } from "@/lib/attachment-store";
import { canContributeToProject, canManageProject } from "@/lib/auth";
import { db } from "@/lib/db";
import { jsonError, requireSameOrigin } from "@/lib/http";
import { loadTicketForUser } from "@/lib/ticket-access";

type Context = { params: Promise<{ ticketId: string; attachmentId: string }> };

export async function GET(_request: Request, context: Context) {
  const { ticketId, attachmentId } = await context.params;
  const access = await loadTicketForUser(ticketId);
  if ("error" in access) return access.error;
  const attachment = await db.attachment.findFirst({ where: { id: attachmentId, ticketId } });
  if (!attachment) return jsonError("File not found.", 404);
  const bytes = await loadFile(attachment.storageKey).catch(() => null);
  if (!bytes) return jsonError("The stored file is missing.", 410);
  // Always downloaded, never rendered by the browser on this origin.
  return new Response(new Uint8Array(bytes), {
    headers: {
      "content-type": attachment.mimeType,
      "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(attachment.fileName)}`,
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
      "cache-control": "private, no-store",
    },
  });
}

export async function DELETE(request: Request, context: Context) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { ticketId, attachmentId } = await context.params;
  const access = await loadTicketForUser(ticketId);
  if ("error" in access) return access.error;
  const { user, ticket } = access;
  const attachment = await db.attachment.findFirst({ where: { id: attachmentId, ticketId } });
  if (!attachment) return jsonError("File not found.", 404);
  const isOwner = attachment.uploaderId === user.id && (await canContributeToProject(user, ticket.projectId));
  if (!isOwner && !(await canManageProject(user, ticket.projectId))) return jsonError("Only the uploader or a project manager can delete this file.", 403);
  await db.$transaction([
    db.attachment.delete({ where: { id: attachment.id } }),
    db.ticketEvent.create({ data: { ticketId, actorId: user.id, action: "ATTACHMENT_REMOVED", details: JSON.stringify({ fileName: attachment.fileName }) } }),
    db.auditEvent.create({ data: { actorId: user.id, projectId: ticket.projectId, action: "ATTACHMENT_REMOVED", entity: "ticket", entityId: ticketId } }),
  ]);
  await removeFile(attachment.storageKey);
  return Response.json({ deleted: true });
}
