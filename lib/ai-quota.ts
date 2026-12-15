import { db } from "@/lib/db";
import { jsonError } from "@/lib/http";
import { recordHit, retryAfter } from "@/lib/limits";

const positive = (value: string | undefined, fallback: number) => (Number(value) > 0 ? Number(value) : fallback);

/** Per-user AI limits: a burst limit per minute and a total per 24 hours. */
export async function enforceAiQuota(userId: string) {
  const perMinute = positive(process.env.AI_RATE_PER_MINUTE, 8);
  const perDay = positive(process.env.AI_DAILY_LIMIT, 150);
  const key = `ai:${userId}`;
  const wait = retryAfter(key, perMinute, 60_000);
  if (wait) return jsonError(`Too many AI requests. Wait ${wait} seconds and retry.`, 429);
  recordHit(key, 60_000);
  const since = new Date(Date.now() - 86_400_000);
  const [workspace, investigation] = await Promise.all([
    db.workspaceAiUsageRecord.count({ where: { userId, createdAt: { gte: since } } }),
    db.aiUsageRecord.count({ where: { userId, createdAt: { gte: since } } }),
  ]);
  if (workspace + investigation >= perDay) return jsonError("You have reached today's AI request limit.", 429);
  return null;
}
