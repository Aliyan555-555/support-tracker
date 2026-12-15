import { z } from "zod";

/** Safe readers for JSON columns: one bad row must not break a whole conversation. */

const citationSchema = z.object({
  sourceId: z.string(),
  reason: z.string(),
  quote: z.string().optional(),
  kind: z.enum(["reference", "project", "ticket", "knowledge", "web"]),
  title: z.string(),
  projectId: z.string().optional(),
  projectName: z.string().optional(),
  url: z.string().optional(),
});

export const ticketDraftSchema = z.object({
  projectId: z.string().min(1),
  projectName: z.string(),
  projectKey: z.string(),
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().min(1).max(20000),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]),
  category: z.string().trim().max(80).nullable(),
});

export const memoryDraftSchema = z.object({
  projectId: z.string().min(1),
  projectName: z.string(),
  title: z.string().trim().min(2).max(160),
  content: z.string().trim().min(5).max(6000),
});

function parse<T>(schema: z.ZodType<T>, value: string | null): T | null {
  if (!value) return null;
  try {
    const result = schema.safeParse(JSON.parse(value));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export const readCitations = (value: string) => parse(z.array(citationSchema), value) ?? [];
export const readTicketDraft = (value: string | null) => parse(ticketDraftSchema, value);
export const readMemoryDraft = (value: string | null) => parse(memoryDraftSchema, value);

type StoredMessage = {
  id: string; conversationId: string; role: string; content: string; citations: string;
  ticketDraft: string | null; memoryDraft: string | null; memoryNoteId: string | null;
  trust: string; warning: string | null; createdTicketId: string | null; createdTicketKey: string | null; createdAt: Date;
};

export function presentMessage(message: StoredMessage) {
  return {
    id: message.id,
    role: message.role,
    content: message.content,
    createdAt: message.createdAt,
    trust: message.trust,
    warning: message.warning,
    citations: readCitations(message.citations),
    ticketDraft: readTicketDraft(message.ticketDraft),
    memoryDraft: readMemoryDraft(message.memoryDraft),
    memorySaved: Boolean(message.memoryNoteId),
    createdTicket: message.createdTicketId && message.createdTicketKey ? { id: message.createdTicketId, key: message.createdTicketKey } : null,
  };
}
