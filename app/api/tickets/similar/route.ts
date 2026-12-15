import { similarity } from "@/lib/ai/retrieval";
import { canAccessProject, getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { jsonError } from "@/lib/http";

/** Possible duplicates, computed locally: no AI call and no tokens. */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  const params = new URL(request.url).searchParams;
  const projectId = params.get("projectId") ?? "";
  const query = `${params.get("title") ?? ""} ${(params.get("description") ?? "").slice(0, 1500)}`.trim();
  const exclude = params.get("excludeId");
  if (!projectId || !(await canAccessProject(user, projectId))) return jsonError("Project not found.", 404);
  if (query.length < 8) return Response.json({ similar: [] });
  const tickets = await db.ticket.findMany({
    where: { projectId, ...(exclude ? { id: { not: exclude } } : {}) },
    orderBy: { updatedAt: "desc" },
    take: 500,
    select: { id: true, key: true, title: true, description: true, status: true },
  });
  const similar = tickets
    .map(({ description, ...ticket }) => ({ ...ticket, score: Math.max(similarity(query, ticket.title), similarity(query, `${ticket.title} ${description}`)) }))
    .filter((ticket) => ticket.score >= 0.2)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);
  return Response.json({ similar });
}
