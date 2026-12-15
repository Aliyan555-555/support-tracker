import { getCurrentUser, hasAdminAiAccess } from "@/lib/auth";
import { db } from "@/lib/db";
import { jsonError } from "@/lib/http";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required.", 401);
  if (!hasAdminAiAccess(user.role)) return jsonError("Admin permission required.", 403);
  const since = new Date(Date.now() - 7 * 86_400_000);
  const query = { where: { createdAt: { gte: since } }, _count: true, _sum: { inputTokens: true, outputTokens: true } } as const;
  const [workspace, investigation] = await Promise.all([db.workspaceAiUsageRecord.aggregate(query), db.aiUsageRecord.aggregate(query)]);
  return Response.json({
    days: 7,
    requests: workspace._count + investigation._count,
    inputTokens: (workspace._sum.inputTokens ?? 0) + (investigation._sum.inputTokens ?? 0),
    outputTokens: (workspace._sum.outputTokens ?? 0) + (investigation._sum.outputTokens ?? 0),
  });
}
