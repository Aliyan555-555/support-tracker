import { z } from "zod";
import { canAccessProject, canContributeToProject, canManageProject, getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { jsonError, requireSameOrigin } from "@/lib/http";
import { notify, projectStaffIds } from "@/lib/notify";

const updateInput = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  description: z.string().trim().min(1).max(20000).optional(),
  status: z.enum(["OPEN", "IN_PROGRESS", "NEEDS_INFO", "BLOCKED", "TESTING", "RESOLVED", "CLOSED"]).optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
  category: z.string().trim().max(80).nullable().optional(),
  assigneeId: z.string().min(1).nullable().optional(),
}).refine((value) => Object.keys(value).length > 0);

export async function GET(_request: Request, context: { params: Promise<{ ticketId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  const { ticketId } = await context.params;
  const ticket = await db.ticket.findUnique({
    where: { id: ticketId },
    include: {
      project: { select: { id: true, name: true, key: true, categories: true } },
      reporter: { select: { id: true, name: true, email: true } },
      assignee: { select: { id: true, name: true, email: true } },
      comments: { orderBy: { createdAt: "asc" }, include: { author: { select: { id: true, name: true, role: true } } } },
      events: { orderBy: { createdAt: "desc" }, take: 30, include: { actor: { select: { id: true, name: true } } } },
    },
  });
  if (!ticket || !(await canAccessProject(user, ticket.projectId))) return jsonError("Ticket not found.", 404);
  return Response.json({ ticket });
}

export async function PATCH(request: Request, context: { params: Promise<{ ticketId: string }> }) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  const { ticketId } = await context.params;
  const existing = await db.ticket.findUnique({ where: { id: ticketId } });
  if (!existing || !(await canAccessProject(user, existing.projectId))) return jsonError("Ticket not found.", 404);
  if (!(await canContributeToProject(user, existing.projectId))) return jsonError("This project is read-only for your account.", 403);
  const parsed = updateInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Ticket update is invalid.", 400);
  if (user.role === "VIEWER") return jsonError("Viewers cannot update tickets.", 403);
  if (user.role === "DEVELOPER") {
    if (existing.assigneeId !== user.id) return jsonError("Developers may update status only on tickets assigned to them.", 403);
    if (Object.keys(parsed.data).some((key) => key !== "status")) return jsonError("Developers may update status only on tickets assigned to them.", 403);
  }
  if (user.role === "PROJECT_MANAGER" && !(await canManageProject(user, existing.projectId))) {
    return jsonError("Project manager permission required.", 403);
  }

  if (parsed.data.assigneeId) {
    const member = await db.projectMember.findFirst({
      where: { projectId: existing.projectId, userId: parsed.data.assigneeId, user: { role: { not: "CLIENT" } } },
      select: { id: true },
    });
    if (!member) return jsonError("Assignee must be a project member.", 400);
  }
  if (parsed.data.category) {
    const category = await db.projectCategory.findUnique({
      where: { projectId_name: { projectId: existing.projectId, name: parsed.data.category } },
      select: { id: true },
    });
    if (!category) return jsonError("Category is not configured for this project.", 400);
  }

  const changes = Object.fromEntries(
    Object.entries(parsed.data).filter(([key, value]) => value !== undefined && value !== existing[key as keyof typeof existing]),
  );
  if (Object.keys(changes).length === 0) return Response.json({ ticket: existing });
  const ticket = await db.$transaction(async (transaction) => {
    const updated = await transaction.ticket.update({
      where: { id: ticketId },
      data: parsed.data,
      include: { project: { select: { id: true, name: true, key: true } }, assignee: { select: { id: true, name: true } } },
    });
    await transaction.ticketEvent.create({
      data: { ticketId, actorId: user.id, action: "TICKET_UPDATED", details: JSON.stringify(changes) },
    });
    await transaction.auditEvent.create({
      data: { actorId: user.id, projectId: existing.projectId, action: "TICKET_UPDATED", entity: "ticket", entityId: ticketId, details: JSON.stringify(changes) },
    });
    await notifyTicketChange(transaction, existing, updated, changes, user.id);
    return updated;
  });
  return Response.json({ ticket });
}

const label = (value: string) => { const text = value.replaceAll("_", " ").toLowerCase(); return text.charAt(0).toUpperCase() + text.slice(1); };

/** Tells the people who care about a ticket what just changed, never the person who changed it. */
async function notifyTicketChange(
  transaction: Parameters<Parameters<typeof db.$transaction>[0]>[0],
  before: { id: string; key: string; title: string; projectId: string; reporterId: string; assigneeId: string | null; priority: string },
  after: { assigneeId: string | null; status: string },
  changes: Record<string, unknown>,
  actorId: string,
) {
  const base = { ticketId: before.id, projectId: before.projectId };
  if ("status" in changes) {
    const reporter = await transaction.user.findUnique({ where: { id: before.reporterId }, select: { role: true } });
    const status = label(after.status);
    // Clients hear about every status change; the assignee hears about changes made by others.
    if (reporter?.role === "CLIENT") {
      await notify(transaction, [before.reporterId], { kind: "TICKET_STATUS", title: `Your ticket ${before.key} is now ${status}`, body: before.title, ...base });
    }
    if (before.assigneeId && before.assigneeId !== before.reporterId) {
      await notify(transaction, [before.assigneeId].filter((id) => id !== actorId), { kind: "TICKET_STATUS", title: `${before.key} moved to ${status}`, body: before.title, ...base });
    }
  }
  if ("assigneeId" in changes && after.assigneeId && after.assigneeId !== actorId) {
    await notify(transaction, [after.assigneeId], { kind: "TICKET_ASSIGNED", title: `${before.key} was assigned to you`, body: before.title, ...base });
  }
  if (changes.priority === "CRITICAL") {
    const staff = await projectStaffIds(transaction, before.projectId);
    await notify(transaction, staff.filter((id) => id !== actorId), { kind: "TICKET_CRITICAL", title: `${before.key} is now Critical`, body: before.title, ...base });
  }
}
