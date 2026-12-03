import { cookies } from "next/headers";
import { revokeCurrentSession, SESSION_COOKIE } from "@/lib/auth";
import { requireSameOrigin } from "@/lib/http";

export async function POST(request: Request) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  await revokeCurrentSession();
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  return Response.json({ ok: true });
}
