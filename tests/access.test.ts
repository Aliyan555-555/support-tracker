/** Permission and quota checks against a throwaway SQLite database built from the migrations. */
import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";

const folder = mkdtempSync(path.join(tmpdir(), "support-tracker-test-"));
process.env.DATABASE_URL = `file:${path.join(folder, "test.db").replaceAll("\\", "/")}`;
process.env.AI_DAILY_LIMIT = "1";

let auth: typeof import("../lib/auth");
let quota: typeof import("../lib/ai-quota");
let db: typeof import("../lib/db").db;

before(async () => {
  execSync("npx prisma migrate deploy", { stdio: "pipe", env: process.env });
  auth = await import("../lib/auth");
  quota = await import("../lib/ai-quota");
  db = (await import("../lib/db")).db;
  await db.project.create({ data: { id: "p", name: "P", key: "P" } });
  for (const [id, role, membership] of [["viewer", "DEVELOPER", "VIEWER"], ["dev", "DEVELOPER", "DEVELOPER"], ["manager", "PROJECT_MANAGER", "MANAGER"], ["outsider", "ADMIN", null]] as const) {
    await db.user.create({ data: { id, name: id, email: `${id}@test.local`, passwordHash: "x", role } });
    if (membership) await db.projectMember.create({ data: { projectId: "p", userId: id, role: membership } });
  }
});

after(async () => {
  await db?.$disconnect();
  rmSync(folder, { recursive: true, force: true });
});

const as = (id: string, role: import("../lib/auth").AppRole) => ({ id, role, name: id, email: `${id}@test.local` });

test("project permissions follow membership", async () => {
  assert.equal(await auth.canAccessProject(as("outsider", "ADMIN"), "p"), false);
  assert.equal(await auth.canContributeToProject(as("viewer", "DEVELOPER"), "p"), false);
  assert.equal(await auth.canContributeToProject(as("dev", "DEVELOPER"), "p"), true);
  assert.equal(await auth.canManageProject(as("dev", "DEVELOPER"), "p"), false);
  assert.equal(await auth.canManageProject(as("manager", "PROJECT_MANAGER"), "p"), true);
});

test("the daily AI limit is enforced from usage records", async () => {
  assert.equal(await quota.enforceAiQuota("dev"), null);
  await db.workspaceAiUsageRecord.create({ data: { userId: "dev", model: "test", durationMs: 1 } });
  assert.equal((await quota.enforceAiQuota("dev"))?.status, 429);
});

test("a client opens a real ticket from a chat, once, and notes stay hidden until then", async () => {
  const { updateClientDraft, openClientTicket } = await import("../lib/client-draft");
  await db.user.create({ data: { id: "client", name: "client", email: "client@test.local", passwordHash: "x", role: "CLIENT" } });
  await db.workspaceAiConversation.create({ data: { id: "chat", userId: "client", projectId: "p", title: "t" } });
  const note = (ticketDraft: object | null, inScope = true) =>
    db.$transaction((tx) => updateClientDraft(tx, { conversationId: "chat", projectId: "p", message: "x", result: { inScope, ticketDraft } as never }));
  const open = () => db.$transaction((tx) => openClientTicket(tx, { conversationId: "chat", userId: "client", project: { id: "p", categories: [] } }));

  assert.equal(await open(), null); // nothing said yet
  await note(null);
  assert.equal(await db.clientDraft.count(), 0);
  await db.workspaceAiMessage.create({ data: { conversationId: "chat", role: "user", content: "export is broken" } });
  await note({ projectId: "p", title: "Export fails", description: "Summary", priority: "HIGH", category: null });
  assert.equal((await db.clientDraft.findUniqueOrThrow({ where: { conversationId: "chat" } })).status, "COLLECTING");

  const ticket = await open();
  assert.ok(ticket?.key);
  assert.equal((await open())?.id, ticket?.id);
  const created = await db.ticket.findUniqueOrThrow({ where: { id: ticket!.id } });
  assert.equal(created.title, "Export fails");
  assert.equal(created.priority, "HIGH");
  assert.equal(created.reporterId, "client");
  const draft = await db.clientDraft.findUniqueOrThrow({ where: { conversationId: "chat" } });
  assert.equal(draft.status, "APPROVED");
  assert.equal(draft.ticketId, ticket!.id);
  assert.equal(await db.ticket.count(), 1);
});

test("the client's 'it is solved' is told to staff once, and only clear claims count", async () => {
  const { claimsResolved, requestClientResolution } = await import("../lib/client-draft");
  for (const text of ["resolve hogaya", "close kar do resolved hogiya", "ho gaya, thanks", "it is fixed now", "solved"]) assert.equal(claimsResolved(text), true, text);
  for (const text of ["not resolved yet", "masla abhi tak hal nahi hua", "is it fixed?", "how do I fix the export", "x".repeat(300) + " resolved"]) assert.equal(claimsResolved(text), false, text);

  // The earlier test left chat "chat" with an open ticket for the client; staff on project "p" are manager and dev.
  const before = await db.notification.count({ where: { kind: "CLIENT_RESOLVED" } });
  const first = await db.$transaction((tx) => requestClientResolution(tx, { conversationId: "chat", userId: "client" }));
  assert.equal(first?.first, true);
  const second = await db.$transaction((tx) => requestClientResolution(tx, { conversationId: "chat", userId: "client" }));
  assert.equal(second?.first, false);
  const sent = await db.notification.findMany({ where: { kind: "CLIENT_RESOLVED" } });
  assert.equal(sent.length - before > 0, true);
  assert.equal(sent.every((item) => item.userId !== "client"), true);
  assert.deepEqual(new Set(sent.map((item) => item.userId)), new Set(["viewer", "dev", "manager"]));

  const ticket = (await db.clientDraft.findUniqueOrThrow({ where: { conversationId: "chat" } })).ticketId!;
  await db.ticket.update({ where: { id: ticket }, data: { status: "RESOLVED" } });
  assert.equal(await db.$transaction((tx) => requestClientResolution(tx, { conversationId: "chat", userId: "client" })), null);
});

test("opening a client ticket notifies the project's staff", async () => {
  const opened = await db.notification.findMany({ where: { kind: "TICKET_FROM_CLIENT" } });
  assert.equal(opened.length > 0, true);
  assert.equal(opened.every((item) => item.userId !== "client" && item.userId !== "outsider"), true);
});
