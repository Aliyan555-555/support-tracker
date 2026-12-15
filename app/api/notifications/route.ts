import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { jsonError, requireSameOrigin } from "@/lib/http";

/** Staff and clients each read only their own notifications. */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return jsonError("Authentication required.", 401);
  const [notifications, unread] = await Promise.all([
    db.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 30 }),
    db.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);
  return Response.json({ notifications, unread });
}

const readInput = z.object({ ids: z.array(z.string()).max(100).optional() });

/** Marks the given notifications, or all of them, as read. */
export async function POST(request: Request) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const user = await getSessionUser();
  if (!user) return jsonError("Authentication required.", 401);
  const parsed = readInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid request.", 400);
  await db.notification.updateMany({
    where: { userId: user.id, readAt: null, ...(parsed.data.ids ? { id: { in: parsed.data.ids } } : {}) },
    data: { readAt: new Date() },
  });
  return Response.json({ ok: true });
}
