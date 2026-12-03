import { db } from "@/lib/db";

export async function recordAudit(input: {
  actorId?: string;
  projectId?: string;
  action: string;
  entity: string;
  entityId: string;
  details?: Record<string, unknown>;
}) {
  await db.auditEvent.create({
    data: {
      actorId: input.actorId,
      projectId: input.projectId,
      action: input.action,
      entity: input.entity,
      entityId: input.entityId,
      details: JSON.stringify(input.details ?? {}),
    },
  });
}
