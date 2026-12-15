import { loadChatAdmin, visibleOwners } from "@/lib/chat-oversight";
import { db } from "@/lib/db";

export async function GET() {
  const admin = await loadChatAdmin();
  if ("error" in admin) return admin.error;
  const select = {
    id: true, title: true, updatedAt: true, deletedAt: true,
    user: { select: { id: true, name: true, email: true, role: true } },
    project: { select: { id: true, name: true, key: true } },
    draft: { select: { id: true, title: true, status: true, priority: true, ticket: { select: { key: true } } } },
    _count: { select: { messages: true } },
  } as const;
  const where = visibleOwners(admin.user);
  // Waiting drafts are always listed, however old their chat is.
  const [waiting, recent] = await Promise.all([
    db.workspaceAiConversation.findMany({ where: { ...where, draft: { is: { status: "PENDING" } } }, orderBy: { updatedAt: "desc" }, take: 500, select }),
    db.workspaceAiConversation.findMany({ where, orderBy: { updatedAt: "desc" }, take: 500, select }),
  ]);
  // Notes the client has not turned into a ticket yet are not drafts for admins.
  const chats = [...new Map([...waiting, ...recent].map((chat) => [chat.id, { ...chat, draft: chat.draft?.status === "COLLECTING" ? null : chat.draft }])).values()]
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  return Response.json({ chats });
}
