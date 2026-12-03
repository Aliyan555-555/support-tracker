import { z } from "zod";
import { canManageProject, canAccessProject, getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { jsonError, requireSameOrigin } from "@/lib/http";

const categoryInput = z.object({ name: z.string().trim().min(2).max(80) });

export async function GET(_request: Request, context: { params: Promise<{ projectId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  const { projectId } = await context.params;
  if (!(await canAccessProject(user, projectId))) return jsonError("Project not found.", 404);
  const categories = await db.projectCategory.findMany({ where: { projectId }, orderBy: { name: "asc" } });
  return Response.json({ categories });
}

export async function POST(request: Request, context: { params: Promise<{ projectId: string }> }) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  const { projectId } = await context.params;
  if (!(await canManageProject(user, projectId))) return jsonError("Project management permission required.", 403);
  const parsed = categoryInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Category name must be between 2 and 80 characters.", 400);
  try {
    const category = await db.projectCategory.create({ data: { projectId, name: parsed.data.name } });
    return Response.json({ category }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "P2002") return jsonError("That category already exists.", 409);
    throw error;
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ projectId: string }> }) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  const { projectId } = await context.params;
  if (!(await canManageProject(user, projectId))) return jsonError("Project management permission required.", 403);
  const parsed = z.object({ categoryId: z.string().min(1) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Choose a category to remove.", 400);
  const deleted = await db.projectCategory.deleteMany({ where: { id: parsed.data.categoryId, projectId } });
  if (!deleted.count) return jsonError("Category not found.", 404);
  return Response.json({ ok: true });
}
