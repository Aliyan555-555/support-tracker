import { getCurrentUser, hasAdminAiAccess, type AuthUser } from "@/lib/auth";
import { jsonError } from "@/lib/http";

/** Only Admins may read other people's chats. */
export async function loadChatAdmin() {
  const user = await getCurrentUser();
  if (!user) return { error: jsonError("Authentication required.", 401) } as const;
  if (!hasAdminAiAccess(user.role)) return { error: jsonError("Admin permission required.", 403) } as const;
  return { user } as const;
}

/** As on the team screen, Super Admin accounts are not visible to Admins. */
export const visibleOwners = (actor: AuthUser) => (actor.role === "SUPER_ADMIN" ? {} : { user: { role: { not: "SUPER_ADMIN" } } });
