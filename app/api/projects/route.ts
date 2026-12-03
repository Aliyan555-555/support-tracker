import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { jsonError, requireSameOrigin } from "@/lib/http";

const projectInput = z.object({
  name: z.string().trim().min(2).max(100),
  key: z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9]{1,9}$/),
  description: z.string().trim().max(2000).default(""),
  technologyTags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  const projects = await db.project.findMany({
    where: {
      archived: false,
      ...(user.role === "SUPER_ADMIN" ? {} : { members: { some: { userId: user.id } } }),
    },
    orderBy: { updatedAt: "desc" },
    include: { _count: { select: { tickets: true, members: true } } },
  });
  return Response.json({ projects });
}

export async function POST(request: Request) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  if (user.role !== "SUPER_ADMIN" && user.role !== "ADMIN") return jsonError("Project administration permission required.", 403);
  const parsed = projectInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Provide a project name and a 2–10 character project key.", 400);

  try {
    const project = await db.project.create({
      data: {
        ...parsed.data,
        technologyTags: JSON.stringify(parsed.data.technologyTags),
        members: { create: { userId: user.id, role: "MANAGER" } },
      },
    });
    await recordAudit({ actorId: user.id, projectId: project.id, action: "PROJECT_CREATED", entity: "project", entityId: project.id });
    return Response.json({ project }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "P2002") return jsonError("That project key is already in use.", 409);
    throw error;
  }
}
