import { getSessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { jsonError } from "@/lib/http";

/** The signed-in client and the one project their account belongs to, or the error to return. */
export async function loadClient() {
  const user = await getSessionUser();
  if (!user) return { error: jsonError("Authentication required.", 401) } as const;
  if (user.role !== "CLIENT") return { error: jsonError("This area is for client accounts.", 403) } as const;
  const project = await db.project.findFirst({
    where: { archived: false, members: { some: { userId: user.id, role: "CLIENT" } } },
    select: { id: true, name: true, key: true, description: true, moodleVersion: true, categories: { select: { name: true } } },
  });
  if (!project) return { error: jsonError("Your project is not available. Contact the support team.", 403) } as const;
  return { user, project } as const;
}
