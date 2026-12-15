import { z } from "zod";
import { AiError, createJsonModel, getAiConfig, NOT_CONFIGURED } from "@/lib/ai/provider";
import { draftReply, suggestTriage } from "@/lib/ai/ticket-help";
import { enforceAiQuota } from "@/lib/ai-quota";
import { canContributeToProject } from "@/lib/auth";
import { db } from "@/lib/db";
import { jsonError, requireSameOrigin } from "@/lib/http";
import { loadTicketForUser } from "@/lib/ticket-access";

const requestInput = z.object({ action: z.enum(["triage", "reply"]), instructions: z.string().trim().max(1000).default(""), consent: z.literal(true) });

/** Suggestions only: nothing on the ticket is changed and nothing is sent to the client. */
export async function POST(request: Request, context: { params: Promise<{ ticketId: string }> }) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const access = await loadTicketForUser((await context.params).ticketId);
  if ("error" in access) return access.error;
  const { user, ticket } = access;
  if (!(await canContributeToProject(user, ticket.projectId))) return jsonError("This project is read-only for your account.", 403);
  const parsed = requestInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Confirm the AI data notice and choose an action.", 400);
  const config = getAiConfig();
  if (!config) return jsonError(NOT_CONFIGURED, 503);
  const limited = await enforceAiQuota(user.id);
  if (limited) return limited;

  const [categories, comments] = await Promise.all([
    db.projectCategory.findMany({ where: { projectId: ticket.projectId }, select: { name: true } }),
    db.ticketComment.findMany({ where: { ticketId: ticket.id }, orderBy: { createdAt: "desc" }, take: 6, include: { author: { select: { name: true } } } }),
  ]);
  const input = {
    title: ticket.title, description: ticket.description, status: ticket.status, priority: ticket.priority,
    categories: categories.map((category) => category.name),
    comments: comments.map((comment) => ({ author: comment.author.name, body: comment.body })),
  };
  const startedAt = Date.now();
  try {
    const model = createJsonModel(config);
    const output = parsed.data.action === "triage"
      ? await suggestTriage(input, model, request.signal)
      : await draftReply(input, parsed.data.instructions, model, request.signal);
    await db.aiUsageRecord.create({
      data: { ticketId: ticket.id, userId: user.id, model: `${config.provider}:${config.model}`, inputTokens: output.usage.inputTokens, outputTokens: output.usage.outputTokens, durationMs: Date.now() - startedAt },
    });
    return Response.json(output.result);
  } catch (error) {
    if (error instanceof AiError) return jsonError(error.message, error.status);
    throw error;
  }
}
