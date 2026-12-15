import { z } from "zod";
import { canManageProject, canAccessProject, getCurrentUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { jsonError, requireSameOrigin } from "@/lib/http";

const memberInput = z.object({
  userId: z.string().min(1),
  role: z.enum(["MANAGER", "MEMBER", "VIEWER"]).default("MEMBER"),
});

export async function GET(_request: Request, context: { params: Promise<{ projectId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  const { projectId } = await context.params;
  if (!(await canAccessProject(user, projectId))) return jsonError("Project not found.", 404);
  const members = await db.projectMember.findMany({
    where: { projectId, user: { role: { not: "CLIENT" } } },
    include: { user: { select: { id: true, name: true, email: true, role: true, active: true } } },
    orderBy: { createdAt: "asc" },
  });
  return Response.json({ members });
}

export async function PATCH(request: Request, context: { params: Promise<{ projectId: string }> }) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  const { projectId } = await context.params;
  if (!(await canManageProject(user, projectId))) return jsonError("Project management permission required.", 403);
  const parsed = z.object({
    userId: z.string().min(1),
    role: z.enum(["MANAGER", "MEMBER", "VIEWER"]),
  }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Choose a project member and valid role.", 400);
  const membership = await db.projectMember.findFirst({
    where: { projectId, userId: parsed.data.userId, user: { role: { not: "CLIENT" } } },
    select: { id: true },
  });
  if (!membership) return jsonError("Project member not found.", 404);
  const updated = await db.projectMember.update({ where: { id: membership.id }, data: { role: parsed.data.role } });
  await recordAudit({ actorId: user.id, projectId, action: "PROJECT_MEMBER_ROLE_CHANGED", entity: "project_member", entityId: updated.id, details: { userId: parsed.data.userId, role: updated.role } });
  return Response.json({ member: updated });
}

export async function DELETE(request: Request, context: { params: Promise<{ projectId: string }> }) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  const { projectId } = await context.params;
  if (!(await canManageProject(user, projectId))) return jsonError("Project management permission required.", 403);
  const parsed = z.object({ userId: z.string().min(1) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Choose a project member to remove.", 400);
  if (parsed.data.userId === user.id) return jsonError("You cannot remove your own project access.", 400);
  const assignedCount = await db.ticket.count({ where: { projectId, assigneeId: parsed.data.userId, status: { notIn: ["RESOLVED", "CLOSED"] } } });
  if (assignedCount > 0) return jsonError("Reassign this member's open tickets before removing their project access.", 409);
  const deleted = await db.projectMember.deleteMany({ where: { projectId, userId: parsed.data.userId, user: { role: { not: "CLIENT" } } } });
  if (!deleted.count) return jsonError("Project member not found.", 404);
  await recordAudit({ actorId: user.id, projectId, action: "PROJECT_MEMBER_REMOVED", entity: "project_member", entityId: parsed.data.userId });
  return Response.json({ ok: true });
}

export async function POST(request: Request, context: { params: Promise<{ projectId: string }> }) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  const { projectId } = await context.params;
  if (!(await canManageProject(user, projectId))) return jsonError("Project management permission required.", 403);
  const parsed = memberInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Choose a valid user and project role.", 400);
  const target = await db.user.findFirst({ where: { id: parsed.data.userId, active: true, role: { not: "CLIENT" } }, select: { id: true } });
  if (!target) return jsonError("Active user not found.", 404);
  try {
    const member = await db.projectMember.create({ data: { projectId, ...parsed.data } });
    await recordAudit({ actorId: user.id, projectId, action: "PROJECT_MEMBER_ADDED", entity: "project_member", entityId: member.id, details: { userId: target.id, role: member.role } });
    return Response.json({ member }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "P2002") return jsonError("User is already a project member.", 409);
    throw error;
  }
}
