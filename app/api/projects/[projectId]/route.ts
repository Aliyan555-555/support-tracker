import { z } from "zod";
import { canManageProject, canAccessProject, getCurrentUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { jsonError, requireSameOrigin } from "@/lib/http";

const updateInput = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(2000).optional(),
  moodleVersion: z.string().trim().max(40).optional(),
  technologyTags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  archived: z.boolean().optional(),
}).refine((value) => Object.keys(value).length > 0);

export async function GET(_request: Request, context: { params: Promise<{ projectId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  const { projectId } = await context.params;
  if (!(await canAccessProject(user, projectId))) return jsonError("Project not found.", 404);
  const project = await db.project.findUnique({
    where: { id: projectId },
    include: { categories: true, _count: { select: { tickets: true, members: true } } },
  });
  if (!project) return jsonError("Project not found.", 404);
  return Response.json({ project });
}

export async function PATCH(request: Request, context: { params: Promise<{ projectId: string }> }) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  const { projectId } = await context.params;
  if (!(await canManageProject(user, projectId))) return jsonError("Project management permission required.", 403);
  const parsed = updateInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Project update is invalid.", 400);
  const { technologyTags, ...rest } = parsed.data;
  const project = await db.project.update({
    where: { id: projectId },
    data: { ...rest, ...(technologyTags ? { technologyTags: JSON.stringify(technologyTags) } : {}) },
  }).catch((error: unknown) => {
    if (error instanceof Error && "code" in error && error.code === "P2025") return null;
    throw error;
  });
  if (!project) return jsonError("Project not found.", 404);
  await recordAudit({ actorId: user.id, projectId, action: "PROJECT_UPDATED", entity: "project", entityId: projectId, details: rest });
  return Response.json({ project });
}
