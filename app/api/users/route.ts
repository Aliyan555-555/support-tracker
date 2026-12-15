import { hash } from "bcryptjs";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { jsonError, requireSameOrigin } from "@/lib/http";

const userInput = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(254),
  password: z.string().min(12).max(128),
  role: z.enum(["ADMIN", "PROJECT_MANAGER", "DEVELOPER", "VIEWER"]),
});

export async function GET() {
  const actor = await getCurrentUser();
  if (!actor) return jsonError("Authentication required.", 401);
  if (actor.role !== "SUPER_ADMIN" && actor.role !== "ADMIN") return jsonError("User administration permission required.", 403);
  const users = await db.user.findMany({
    // Client accounts are managed per project, not as team members.
    where: { role: { notIn: actor.role === "SUPER_ADMIN" ? ["CLIENT"] : ["CLIENT", "SUPER_ADMIN"] } },
    select: { id: true, name: true, email: true, role: true, active: true, createdAt: true },
    orderBy: { name: "asc" },
  });
  return Response.json({ users });
}

export async function POST(request: Request) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const actor = await getCurrentUser();
  if (!actor) return jsonError("Authentication required.", 401);
  if (actor.role !== "SUPER_ADMIN" && actor.role !== "ADMIN") return jsonError("User administration permission required.", 403);
  const parsed = userInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Enter a name, valid email, password with at least 12 characters, and role.", 400);
  const passwordHash = await hash(parsed.data.password, 12);
  const userData = {
    name: parsed.data.name,
    email: parsed.data.email,
    role: parsed.data.role,
  };
  try {
    const user = await db.user.create({
      data: { ...userData, email: parsed.data.email.toLowerCase(), passwordHash },
      select: { id: true, name: true, email: true, role: true, active: true },
    });
    await recordAudit({ actorId: actor.id, action: "USER_CREATED", entity: "user", entityId: user.id, details: { role: user.role } });
    return Response.json({ user }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "P2002") return jsonError("An account already exists for that email.", 409);
    throw error;
  }
}
