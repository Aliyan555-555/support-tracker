import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { db } from "@/lib/db";

export const SESSION_COOKIE = "support_tracker_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14;

export type AppRole = "SUPER_ADMIN" | "ADMIN" | "PROJECT_MANAGER" | "DEVELOPER" | "VIEWER";
export type AuthUser = { id: string; name: string; email: string; role: AppRole };

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await db.session.create({ data: { tokenHash: hashToken(token), userId, expiresAt } });
  return { token, expiresAt };
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const session = await db.session.findUnique({
    where: { tokenHash: hashToken(token) },
    select: { expiresAt: true, user: { select: { id: true, name: true, email: true, role: true, active: true } } },
  });
  if (!session || session.expiresAt <= new Date() || !session.user.active) return null;

  return {
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
    role: session.user.role as AppRole,
  };
}

export async function revokeCurrentSession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return;
  await db.session.deleteMany({ where: { tokenHash: hashToken(token) } });
}

export function hasAdminAiAccess(role: AppRole) {
  return role === "SUPER_ADMIN" || role === "ADMIN";
}

export async function canAccessProject(user: AuthUser, projectId: string) {
  if (user.role === "SUPER_ADMIN") return true;
  const membership = await db.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId: user.id } },
    select: { id: true },
  });
  return membership !== null;
}

export async function getProjectMembership(user: AuthUser, projectId: string) {
  if (user.role === "SUPER_ADMIN") return { role: "MANAGER" };
  return db.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId: user.id } },
    select: { role: true },
  });
}

export async function canContributeToProject(user: AuthUser, projectId: string) {
  if (user.role === "VIEWER") return false;
  const membership = await getProjectMembership(user, projectId);
  return membership !== null && membership.role !== "VIEWER";
}

export async function canManageProject(user: AuthUser, projectId: string) {
  if (user.role === "SUPER_ADMIN") return true;
  if (user.role === "ADMIN") return canAccessProject(user, projectId);
  if (user.role !== "PROJECT_MANAGER") return false;
  const membership = await getProjectMembership(user, projectId);
  return membership?.role === "MANAGER";
}
