import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { jsonError, requireSameOrigin } from "@/lib/http";

const updateInput = z.object({
  role: z.enum(["ADMIN", "PROJECT_MANAGER", "DEVELOPER", "VIEWER", "SUPER_ADMIN"]).optional(),
  active: z.boolean().optional(),
}).refine((value) => Object.keys(value).length > 0);

export async function PATCH(request: Request, context: { params: Promise<{ userId: string }> }) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const actor = await getCurrentUser();
  if (!actor) return jsonError("Authentication required.", 401);
  if (actor.role !== "SUPER_ADMIN") return jsonError("Only a Super Admin can change account roles or access.", 403);
  const { userId } = await context.params;
  const parsed = updateInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("User update is invalid.", 400);
  if (userId === actor.id && parsed.data.active === false) return jsonError("You cannot deactivate your own account.", 400);

  const existing = await db.user.findUnique({ where: { id: userId }, select: { id: true, role: true } });
  // A client account can never be promoted into the team.
  if (!existing || existing.role === "CLIENT") return jsonError("User not found.", 404);
  if (existing.role === "SUPER_ADMIN" && (parsed.data.role !== undefined && parsed.data.role !== "SUPER_ADMIN" || parsed.data.active === false)) {
    const otherActiveAdmins = await db.user.count({
      where: { id: { not: userId }, active: true, role: "SUPER_ADMIN" },
    });
    if (otherActiveAdmins === 0) return jsonError("At least one active Super Admin must remain.", 409);
  }

  const user = await db.user.update({
    where: { id: userId },
    data: parsed.data,
    select: { id: true, name: true, email: true, role: true, active: true },
  });
  await recordAudit({ actorId: actor.id, action: "USER_UPDATED", entity: "user", entityId: userId, details: parsed.data });
  return Response.json({ user });
}
