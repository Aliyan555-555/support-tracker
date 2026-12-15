import { Prisma } from "@prisma/client";

type CreateTicketInput = {
  projectId: string;
  title: string;
  description: string;
  priority: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  category: string | null;
  assigneeId: string | null;
  reporterId: string;
  /** Who performed the creation, when it is not the reporter (an admin approving a client draft). */
  actorId?: string;
};

export async function createTicketInTransaction(
  transaction: Prisma.TransactionClient,
  input: CreateTicketInput,
) {
  const { actorId = input.reporterId, ...data } = input;
  const project = await transaction.project.update({
    where: { id: input.projectId },
    data: { nextTicketNumber: { increment: 1 } },
    select: { key: true, nextTicketNumber: true },
  });
  const key = `${project.key}-${String(project.nextTicketNumber - 1).padStart(4, "0")}`;
  const created = await transaction.ticket.create({
    data: { ...data, key },
    include: {
      project: { select: { id: true, name: true, key: true } },
      assignee: { select: { id: true, name: true } },
    },
  });
  await transaction.ticketEvent.create({
    data: { ticketId: created.id, actorId, action: "TICKET_CREATED", details: JSON.stringify({ key }) },
  });
  await transaction.auditEvent.create({
    data: { actorId, projectId: created.projectId, action: "TICKET_CREATED", entity: "ticket", entityId: created.id, details: JSON.stringify({ key }) },
  });
  return created;
}
