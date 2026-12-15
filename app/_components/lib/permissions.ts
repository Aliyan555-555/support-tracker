import type { Project, Ticket, User } from "../types";

/** Mirrors the server rules so the UI only offers actions that will be accepted. The server still enforces them. */
export const isAdmin = (user: User) => user.role === "SUPER_ADMIN" || user.role === "ADMIN";

export function canContribute(user: User, project: Project | undefined) {
  if (!project || user.role === "VIEWER") return false;
  return user.role === "SUPER_ADMIN" || (project.myRole !== null && project.myRole !== "VIEWER");
}

export function canManage(user: User, project: Project | undefined) {
  if (!project) return false;
  if (user.role === "SUPER_ADMIN") return true;
  if (user.role === "ADMIN") return project.myRole !== null;
  return user.role === "PROJECT_MANAGER" && project.myRole === "MANAGER";
}

export type TicketAccess = { status: boolean; fields: boolean };

export function ticketAccess(user: User, ticket: Pick<Ticket, "assignee">, project: Project | undefined): TicketAccess {
  if (!canContribute(user, project)) return { status: false, fields: false };
  if (user.role === "DEVELOPER") return { status: ticket.assignee?.id === user.id, fields: false };
  if (user.role === "PROJECT_MANAGER" && !canManage(user, project)) return { status: false, fields: false };
  return { status: true, fields: true };
}
