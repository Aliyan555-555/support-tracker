import { z } from "zod";
import { canContributeToProject, canAccessProject, getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { jsonError, requireSameOrigin } from "@/lib/http";
import { notify } from "@/lib/notify";

const commentInput = z.object({ body: z.string().trim().min(1).max(10000) });

export async function POST(request: Request, context: { params: Promise<{ ticketId: string }> }) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  const { ticketId } = await context.params;
  const ticket = await db.ticket.findUnique({ where: { id: ticketId }, select: { id: true, key: true, title: true, projectId: true, assigneeId: true, reporterId: true, reporter: { select: { role: true } } } });
  if (!ticket || !(await canAccessProject(user, ticket.projectId))) return jsonError("Ticket not found.", 404);
  if (!(await canContributeToProject(user, ticket.projectId))) return jsonError("This project is read-only for your account.", 403);
  const parsed = commentInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Comment cannot be empty and must be under 10,000 characters.", 400);

  const comment = await db.$transaction(async (transaction) => {
    await transaction.ticket.update({ where: { id: ticketId }, data: { updatedAt: new Date() } });
    const created = await transaction.ticketComment.create({
      data: { ticketId, authorId: user.id, body: parsed.data.body },
      include: { author: { select: { id: true, name: true, role: true } } },
    });
    await transaction.ticketEvent.create({
      data: { ticketId, actorId: user.id, action: "COMMENT_ADDED", details: JSON.stringify({ commentId: created.id }) },
    });
    await transaction.auditEvent.create({
      data: { actorId: user.id, projectId: ticket.projectId, action: "COMMENT_ADDED", entity: "ticket", entityId: ticketId },
    });
    // Comments are internal: the assignee and a staff reporter hear about them, a client does not.
    const people = [ticket.assigneeId, ticket.reporter.role === "CLIENT" ? null : ticket.reporterId].filter((id): id is string => Boolean(id) && id !== user.id);
    await notify(transaction, people, { kind: "TICKET_COMMENT", title: `${user.name} commented on ${ticket.key}`, body: parsed.data.body.slice(0, 200), ticketId, projectId: ticket.projectId });
    return created;
  });
  return Response.json({ comment }, { status: 201 });
}
