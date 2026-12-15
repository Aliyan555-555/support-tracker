"use client";

import { createContext, useContext } from "react";
import type { Project, Ticket, User } from "./types";

export type WorkspaceData = {
  user: User;
  projects: Project[];
  tickets: Ticket[];
  users: User[];
  loading: boolean;
  reload: () => Promise<void>;
  reloadUsers: () => Promise<void>;
  openTicket: (ticketId: string) => void;
};

export const WorkspaceContext = createContext<WorkspaceData | null>(null);

export function useWorkspace() {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error("useWorkspace must be used inside the workspace.");
  return value;
}
