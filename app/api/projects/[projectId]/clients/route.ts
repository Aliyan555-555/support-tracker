import { hash } from "bcryptjs";
import { z } from "zod";
import { canManageProject, getCurrentUser, hasAdminAiAccess } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { jsonError, requireSameOrigin } from "@/lib/http";

const clientInput = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(12).max(128),
});
const activeInput = z.object({ userId: z.string().min(1), active: z.boolean() });
const passwordInput = z.object({ userId: z.string().min(1), password: clientInput.shape.password });
const clientSelect = { id: true, name: true, email: true, active: true, createdAt: true } as const;

type Context = { params: Promise<{ projectId: string }> };

/** Client accounts are created and managed by an Admin of the project. */
async function authorize(context: Context) {
  const user = await getCurrentUser();
  if (!user) return { error: jsonError("Authentication required.", 401) } as const;
  const { projectId } = await context.params;
  if (!hasAdminAiAccess(user.role) || !(await canManageProject(user, projectId))) return { error: jsonError("Admin permission required.", 403) } as const;
  const project = await db.project.findFirst({ where: { id: projectId, archived: false }, select: { id: true } });
  if (!project) return { error: jsonError("Project not found.", 404) } as const;
  return { user, projectId } as const;
}

const inProject = (projectId: string) => ({ role: "CLIENT", memberships: { some: { projectId, role: "CLIENT" } } });

export async function GET(_request: Request, context: Context) {
  const auth = await authorize(context);
  if ("error" in auth) return auth.error;
  const clients = await db.user.findMany({ where: inProject(auth.projectId), select: clientSelect, orderBy: { name: "asc" } });
  return Response.json({ clients });
}

export async function POST(request: Request, context: Context) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const auth = await authorize(context);
  if ("error" in auth) return auth.error;
  const parsed = clientInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Enter a name, a valid email and a password with at least 12 characters.", 400);
  const { name, email, password } = parsed.data;
  try {
    const client = await db.user.create({
      data: { name, email, passwordHash: await hash(password, 12), role: "CLIENT", memberships: { create: { projectId: auth.projectId, role: "CLIENT" } } },
      select: clientSelect,
    });
    await recordAudit({ actorId: auth.user.id, projectId: auth.projectId, action: "CLIENT_USER_CREATED", entity: "user", entityId: client.id });
    return Response.json({ client }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "P2002") return jsonError("An account with that email already exists.", 409);
    throw error;
  }
}

export async function PATCH(request: Request, context: Context) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const auth = await authorize(context);
  if ("error" in auth) return auth.error;
  const body: unknown = await request.json().catch(() => null);

  const reset = passwordInput.safeParse(body);
  if (reset.success) {
    const { userId, password } = reset.data;
    const changed = await db.user.updateMany({ where: { id: userId, ...inProject(auth.projectId) }, data: { passwordHash: await hash(password, 12) } });
    if (!changed.count) return jsonError("Client account not found.", 404);
    // Whoever was signed in with the old password has to sign in again.
    await db.session.deleteMany({ where: { userId } });
    await recordAudit({ actorId: auth.user.id, projectId: auth.projectId, action: "CLIENT_PASSWORD_RESET", entity: "user", entityId: userId });
    return Response.json({ ok: true });
  }

  const parsed = activeInput.safeParse(body);
  if (!parsed.success) return jsonError("Choose a client account and a password with at least 12 characters.", 400);
  const updated = await db.user.updateMany({ where: { id: parsed.data.userId, ...inProject(auth.projectId) }, data: { active: parsed.data.active } });
  if (!updated.count) return jsonError("Client account not found.", 404);
  if (!parsed.data.active) await db.session.deleteMany({ where: { userId: parsed.data.userId } });
  await recordAudit({ actorId: auth.user.id, projectId: auth.projectId, action: parsed.data.active ? "CLIENT_USER_REACTIVATED" : "CLIENT_USER_DEACTIVATED", entity: "user", entityId: parsed.data.userId });
  return Response.json({ ok: true });
}
