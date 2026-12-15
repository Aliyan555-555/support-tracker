import { canAccessProject, getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { jsonError } from "@/lib/http";

/** Resolves the signed-in user and a ticket they may see, or the error response to return. */
export async function loadTicketForUser(ticketId: string) {
  const user = await getCurrentUser();
  if (!user) return { error: jsonError("Authentication required.", 401) } as const;
  const ticket = await db.ticket.findUnique({ where: { id: ticketId } });
  if (!ticket || !(await canAccessProject(user, ticket.projectId))) return { error: jsonError("Ticket not found.", 404) } as const;
  return { user, ticket } as const;
}
