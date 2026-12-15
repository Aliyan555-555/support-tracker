import { z } from "zod";
import { canContributeToProject } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { loadChatAdmin, visibleOwners } from "@/lib/chat-oversight";
import { db } from "@/lib/db";
import { jsonError, requireSameOrigin } from "@/lib/http";
import { createTicketInTransaction } from "@/lib/tickets";

const reviewInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("dismiss") }),
  z.object({
    action: z.literal("approve"),
    title: z.string().trim().min(3).max(200),
    description: z.string().trim().min(1).max(20000),
    priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]),
    category: z.string().trim().max(80).nullable(),
  }),
]);

class AlreadyReviewedError extends Error {}
const REVIEWED = "This draft has already been reviewed.";

/** An admin turns a client draft into a real ticket, or dismisses it. */
export async function POST(request: Request, context: { params: Promise<{ draftId: string }> }) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const admin = await loadChatAdmin();
  if ("error" in admin) return admin.error;
  const { user } = admin;
  const parsed = reviewInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Enter a title, description and priority for the ticket.", 400);
  const { draftId } = await context.params;
  const draft = await db.clientDraft.findFirst({
    where: { id: draftId, conversation: visibleOwners(user) },
    include: { conversation: { select: { userId: true } }, project: { select: { archived: true, categories: { select: { name: true } } } } },
  });
  if (!draft) return jsonError("Draft not found.", 404);
  if (draft.status !== "PENDING") return jsonError(REVIEWED, 409);
  const reviewed = { reviewedById: user.id, reviewedAt: new Date() };

  if (parsed.data.action === "dismiss") {
    const dismissed = await db.clientDraft.updateMany({ where: { id: draft.id, status: "PENDING" }, data: { status: "DISMISSED", ...reviewed } });
    if (!dismissed.count) return jsonError(REVIEWED, 409);
    await recordAudit({ actorId: user.id, projectId: draft.projectId, action: "CLIENT_DRAFT_DISMISSED", entity: "client_draft", entityId: draft.id });
    return Response.json({ ok: true });
  }

  const { title, description, priority, category } = parsed.data;
  if (!(await canContributeToProject(user, draft.projectId))) return jsonError("Add yourself to this project before creating its tickets.", 403);
  if (draft.project.archived) return jsonError("Archived projects cannot receive new tickets.", 409);
  if (category && !draft.project.categories.some((item) => item.name === category)) return jsonError("Category is not configured for this project.", 400);

  try {
    const ticket = await db.$transaction(async (transaction) => {
      const claimed = await transaction.clientDraft.updateMany({
        where: { id: draft.id, status: "PENDING" },
        data: { status: "APPROVED", title, description, priority, category, ...reviewed },
      });
      if (!claimed.count) throw new AlreadyReviewedError();
      const created = await createTicketInTransaction(transaction, {
        projectId: draft.projectId, title, description, priority, category,
        assigneeId: null, reporterId: draft.conversation.userId, actorId: user.id,
      });
      await transaction.clientDraft.update({ where: { id: draft.id }, data: { ticketId: created.id } });
      return created;
    });
    return Response.json({ ticket: { id: ticket.id, key: ticket.key } }, { status: 201 });
  } catch (error) {
    if (error instanceof AlreadyReviewedError) return jsonError(REVIEWED, 409);
    throw error;
  }
}
