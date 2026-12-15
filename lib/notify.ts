import type { Prisma } from "@prisma/client";

export type NotificationKind =
  | "TICKET_FROM_CLIENT" | "CLIENT_RESOLVED" | "TICKET_STATUS" | "TICKET_ASSIGNED" | "TICKET_COMMENT" | "TICKET_CRITICAL";

type Message = { kind: NotificationKind; title: string; body?: string; ticketId?: string; projectId?: string };

/** One notification per recipient, written in the same transaction as the change that caused it. */
export async function notify(transaction: Prisma.TransactionClient, recipientIds: Iterable<string>, message: Message) {
  const ids = [...new Set(recipientIds)];
  if (!ids.length) return;
  await transaction.notification.createMany({
    data: ids.map((userId) => ({ userId, kind: message.kind, title: message.title, body: message.body ?? "", ticketId: message.ticketId, projectId: message.projectId })),
  });
}

/** Active support staff who work on a project, and Super Admins, who see every project. */
export async function projectStaffIds(transaction: Prisma.TransactionClient, projectId: string) {
  const users = await transaction.user.findMany({
    where: { active: true, OR: [{ role: "SUPER_ADMIN" }, { role: { not: "CLIENT" }, memberships: { some: { projectId } } }] },
    select: { id: true },
  });
  return users.map((user) => user.id);
}
