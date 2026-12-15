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

test("each client chat keeps one draft, and a decided draft stays as decided", async () => {
  const { updateClientDraft } = await import("../lib/client-draft");
  await db.user.create({ data: { id: "client", name: "client", email: "client@test.local", passwordHash: "x", role: "CLIENT" } });
  await db.workspaceAiConversation.create({ data: { id: "chat", userId: "client", projectId: "p", title: "t" } });
  const turn = (message: string, extra: object = {}) =>
    db.$transaction((tx) => updateClientDraft(tx, { conversationId: "chat", projectId: "p", message, result: { inScope: true, ticketDraft: null, ...extra } }));
  const draft = () => db.clientDraft.findUniqueOrThrow({ where: { conversationId: "chat" } });

  await turn("hello", { smallTalk: true });
  assert.equal(await db.clientDraft.count(), 0);
  await turn("export is broken");
  await turn("it happens every time");
  assert.equal((await draft()).description, "export is broken\n\nit happens every time");
  await turn("more", { ticketDraft: { projectId: "p", title: "Export fails", description: "Summary", priority: "HIGH", category: null } });
  await turn("ignored once the assistant has written the draft");
  assert.equal((await draft()).description, "Summary");

  await db.clientDraft.update({ where: { conversationId: "chat" }, data: { status: "DISMISSED" } });
  await turn("again", { ticketDraft: { projectId: "p", title: "Changed", description: "Changed", priority: "LOW", category: null } });
  assert.equal((await draft()).title, "Export fails");
  assert.equal(await db.clientDraft.count(), 1);
});
