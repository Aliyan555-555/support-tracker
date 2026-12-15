import { compare } from "bcryptjs";
import { z } from "zod";
import { createSession, SESSION_COOKIE } from "@/lib/auth";
import { db } from "@/lib/db";
import { clientAddress, jsonError, requireSameOrigin } from "@/lib/http";
import { clearHits, recordHit, retryAfter } from "@/lib/limits";

const loginInput = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
});
const WINDOW_MS = 15 * 60_000;
// Compared against when the account does not exist, so both cases take similar time.
const DUMMY_HASH = "$2b$12$vxN6W6lnmnvMgrT7/7cPruA.ZUXMxiB0fNcAY6QetJXErQGFGoKoC";

export async function POST(request: Request) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  const parsed = loginInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Enter a valid email and password.", 400);
  const email = parsed.data.email.toLowerCase();
  const keys = [{ key: `login:${email}:${clientAddress(request)}`, limit: 5 }, { key: `login:${email}`, limit: 20 }];
  const wait = Math.max(...keys.map(({ key, limit }) => retryAfter(key, limit, WINDOW_MS)));
  if (wait) return jsonError(`Too many failed sign-in attempts. Try again in ${Math.ceil(wait / 60)} minutes.`, 429);

  const user = await db.user.findUnique({
    where: { email },
    select: { id: true, name: true, email: true, role: true, active: true, passwordHash: true },
  });
  const valid = await compare(parsed.data.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid || !user.active) {
    for (const { key } of keys) recordHit(key, WINDOW_MS);
    return jsonError("Email or password is incorrect.", 401);
  }
  clearHits(keys[0].key);
  await db.session.deleteMany({ where: { userId: user.id, expiresAt: { lt: new Date() } } });

  const session = await createSession(user.id);
  const response = Response.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role } });
  response.headers.append("Set-Cookie", `${SESSION_COOKIE}=${session.token}; HttpOnly; SameSite=Lax; Path=/; Expires=${session.expiresAt.toUTCString()}${process.env.NODE_ENV === "production" ? "; Secure" : ""}`);
  return response;
}
