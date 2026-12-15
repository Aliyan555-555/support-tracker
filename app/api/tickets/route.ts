import { z } from "zod";
import { canAccessProject, canContributeToProject, getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { jsonError, requireSameOrigin } from "@/lib/http";
import { createTicketInTransaction } from "@/lib/tickets";

const ticketInput = z.object({
  projectId: z.string().min(1),
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().min(1).max(20000),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).default("MEDIUM"),
  category: z.string().trim().max(80).nullable().optional(),
  assigneeId: z.string().min(1).nullable().optional(),
});

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  const url = new URL(request.url);
  const projectId = url.searchParams.get("projectId") ?? undefined;
  const assignedToMe = url.searchParams.get("assignedToMe") === "true";
  const status = url.searchParams.get("status") ?? undefined;

  const where: Record<string, unknown> = {
    project: user.role === "SUPER_ADMIN" ? { archived: false } : { archived: false, members: { some: { userId: user.id } } },
    ...(projectId ? { projectId } : {}),
    ...(assignedToMe ? { assigneeId: user.id } : {}),
    ...(status ? { status } : {}),
  };
  const tickets = await db.ticket.findMany({
    where,
    orderBy: { updatedAt: "desc" },
    take: 500,
    include: {
      project: { select: { id: true, name: true, key: true } },
      reporter: { select: { id: true, name: true } },
      assignee: { select: { id: true, name: true, email: true } },
      _count: { select: { comments: true } },
    },
  });
  return Response.json({ tickets });
}

export async function POST(request: Request) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  const parsed = ticketInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Enter a project, title, and description.", 400);
  if (!(await canAccessProject(user, parsed.data.projectId))) return jsonError("Project not found.", 404);
  if (!(await canContributeToProject(user, parsed.data.projectId))) return jsonError("This project is read-only for your account.", 403);
  const projectIsActive = await db.project.findFirst({ where: { id: parsed.data.projectId, archived: false }, select: { id: true } });
  if (!projectIsActive) return jsonError("Archived projects cannot receive new tickets.", 409);

  if (parsed.data.assigneeId) {
    const member = await db.projectMember.findFirst({
      where: { projectId: parsed.data.projectId, userId: parsed.data.assigneeId, user: { role: { not: "CLIENT" } } },
      select: { id: true },
    });
    if (!member) return jsonError("Assignee must be an active member of this project.", 400);
  }

  const ticket = await db.$transaction((transaction) => createTicketInTransaction(transaction, {
    projectId: parsed.data.projectId,
    title: parsed.data.title,
    description: parsed.data.description,
    priority: parsed.data.priority,
    category: parsed.data.category || null,
    assigneeId: parsed.data.assigneeId || null,
    reporterId: user.id,
  }));
  return Response.json({ ticket }, { status: 201 });
}
