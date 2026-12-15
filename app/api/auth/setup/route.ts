import { timingSafeEqual } from "node:crypto";
import { hash } from "bcryptjs";
import { z } from "zod";
import { createSession, SESSION_COOKIE } from "@/lib/auth";
import { db } from "@/lib/db";
import { clientAddress, jsonError, requireSameOrigin } from "@/lib/http";
import { recordHit, retryAfter } from "@/lib/limits";

const setupInput = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(254),
  password: z.string().min(12).max(128),
  token: z.string().min(1).max(256),
});

export async function POST(request: Request) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  const configuredToken = process.env.BOOTSTRAP_TOKEN;
  if (!configuredToken) return jsonError("First-admin setup is disabled: BOOTSTRAP_TOKEN is not configured.", 503);

  const attemptKey = `setup:${clientAddress(request)}`;
  if (retryAfter(attemptKey, 5, 15 * 60_000)) return jsonError("Too many setup attempts. Try again later.", 429);

  const parsed = setupInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Enter a name, valid email, password with at least 12 characters, and setup token.", 400);

  const submitted = Buffer.from(parsed.data.token);
  const expected = Buffer.from(configuredToken);
  if (submitted.length !== expected.length || !timingSafeEqual(submitted, expected)) {
    recordHit(attemptKey, 15 * 60_000);
    return jsonError("The setup token is not valid.", 403);
  }

  const passwordHash = await hash(parsed.data.password, 12);
  let user;
  try {
    user = await db.$transaction(async (transaction) => {
      if (await transaction.user.count() !== 0) throw new Error("SETUP_ALREADY_COMPLETE");
      return transaction.user.create({
        data: {
          name: parsed.data.name,
          email: parsed.data.email.toLowerCase(),
          passwordHash,
          role: "SUPER_ADMIN",
        },
        select: { id: true, name: true, email: true, role: true },
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message === "SETUP_ALREADY_COMPLETE") {
      return jsonError("Initial setup has already been completed.", 409);
    }
    if (error instanceof Error && "code" in error && error.code === "P2002") {
      return jsonError("An account already exists for that email.", 409);
    }
    throw error;
  }

  const session = await createSession(user.id);
  const response = Response.json({ user });
  response.headers.append("Set-Cookie", `${SESSION_COOKIE}=${session.token}; HttpOnly; SameSite=Lax; Path=/; Expires=${session.expiresAt.toUTCString()}${process.env.NODE_ENV === "production" ? "; Secure" : ""}`);
  return response;
}
