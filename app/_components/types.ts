import type { Citation, Trust } from "@/lib/ai/sources";

export type { Citation, Trust };

export type User = { id: string; name: string; email: string; role: string; active?: boolean };

export type Project = {
  id: string; name: string; key: string; description: string; technologyTags: string; moodleVersion: string;
  archived: boolean; myRole: string | null; _count?: { tickets: number; members: number };
};

export type Ticket = {
  id: string; key: string; title: string; description: string; status: string; priority: string; category: string | null;
  projectId: string; project: { id: string; name: string; key: string }; assignee: { id: string; name: string } | null;
  reporter?: { id: string; name: string }; createdAt: string; updatedAt: string; _count?: { comments: number };
};

export type TicketDetails = Omit<Ticket, "project"> & {
  project: Ticket["project"] & { categories: Category[] };
  comments: { id: string; body: string; createdAt: string; author: { id: string; name: string } }[];
  events: { id: string; action: string; details: string; createdAt: string; actor: { id: string; name: string } }[];
};

export type Category = { id: string; name: string };
export type Member = { id: string; role: string; user: User };
export type Note = { id: string; title: string; content: string; status: string; source: string; updatedAt: string; clientVisible: boolean };
export type ProjectDocument = { id: string; fileName: string; mimeType: string; size: number; charCount: number; truncated: boolean; clientVisible: boolean; createdAt: string; uploader: { id: string; name: string }; _count: { parts: number } };
export type Attachment = { id: string; fileName: string; mimeType: string; size: number; createdAt: string; uploader: { id: string; name: string } };
export type SimilarTicket = { id: string; key: string; title: string; status: string; score: number };

export type TicketDraft = { projectId: string; projectName: string; projectKey: string; title: string; description: string; priority: string; category: string | null };
export type MemoryDraft = { projectId: string; projectName: string; title: string; content: string };

export type ChatMessage = {
  id: string; role: string; content: string; createdAt: string; trust: Trust; warning: string | null;
  citations: Citation[]; ticketDraft: TicketDraft | null; memoryDraft: MemoryDraft | null; memorySaved: boolean;
  createdTicket: { id: string; key: string } | null;
};
export type Conversation = { id: string; title: string; updatedAt: string; preview?: string };
export type ClientUser = { id: string; name: string; email: string; active: boolean };
export type ClientDraftStatus = { status: string; title: string; resolveRequestedAt?: string | null; ticket: { key: string; status: string } | null };
export type AdminChat = {
  id: string; title: string; updatedAt: string; deletedAt: string | null; user: User;
  project: { id: string; name: string; key: string } | null;
  draft: { id: string; title: string; status: string; priority: string; ticket: { key: string } | null } | null;
};
export type AdminChatDetail = Omit<AdminChat, "project" | "draft"> & {
  project: (NonNullable<AdminChat["project"]> & { categories: { name: string }[] }) | null;
  draft: {
    id: string; title: string; description: string; priority: string; category: string | null; status: string; updatedAt: string;
    ticket: { id: string; key: string } | null;
  } | null;
};
export type AssistantProject = { id: string; name: string; key: string; canContribute: boolean };
