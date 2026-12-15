/**
 * Repairs AI data created before the accuracy changes. Deletes nothing.
 * Dry run:  npx tsx --env-file=.env scripts/fix-ai-data.ts
 * Apply:    npx tsx --env-file=.env scripts/fix-ai-data.ts --apply
 */
import { copyFileSync } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { findViolations } from "../lib/ai/guards";

const db = new PrismaClient();
const apply = process.argv.includes("--apply");

const WARNING = "This earlier answer contains wrong Moodle guidance. type1 sets the course ROLE (3 = Non-editing teacher); it does not un-enrol. To suspend use enrolstatus1=1. Check any course where type1=3 was uploaded.";
const CORRECTED_TITLE = "Corrected: CSV suspension vs un-enrolment";
const CORRECTED_CONTENT = [
  "Replaces an incorrect AI-saved note. Source: https://docs.moodle.org/500/en/Upload_users",
  "- Suspend in one course: Upload users (Update existing users only) with username,course1,enrolstatus1 and enrolstatus1 = 1.",
  "- type1 sets the role: 1 = default course role, 2 = Teacher, 3 = Non-editing teacher. It never un-enrols.",
  "- Upload users has no per-course un-enrol column. Use the Participants page bulk action or the Flat file 'del' operation, after testing on staging.",
  "- Users uploaded earlier with type1 = 3 may hold the Non-editing teacher role. Check those courses.",
].join("\n");

/** Answers from the reviewed chats that are wrong without matching the generic guard. */
function isWrongAnswer(content: string) {
  if (findViolations(content).length) return true;
  const mentionsTypeThree = /\btype1\b/i.test(content) && /(?<![\w.])[`*]*3\b/.test(content);
  const claimsRemoval = /un[\s-]?enrol|kharij|remove/i.test(content);
  const deniesRoleChange = /role change nahi/i.test(content);
  const confirmsRecipe = /sahi aur\s+workable|bilkul theek aur kaam/i.test(content);
  return !/non[\s-]?editing teacher/i.test(content) && ((mentionsTypeThree && claimsRemoval) || deniesRoleChange || confirmsRecipe);
}

function backupDatabase() {
  const url = process.env.DATABASE_URL ?? "";
  if (!url.startsWith("file:")) throw new Error("This script only runs against a local SQLite database.");
  const file = path.resolve("prisma", url.slice(5));
  const target = `${file}.backup-${new Date().toISOString().replace(/[:.]/g, "-")}`;
  copyFileSync(file, target);
  return target;
}

async function main() {
  const [messages, notes] = await Promise.all([
    db.workspaceAiMessage.findMany({ where: { role: "assistant", warning: null }, select: { id: true, content: true, memoryDraft: true } }),
    db.knowledgeNote.findMany({ where: { archived: false } }),
  ]);
  const wrongMessages = messages.filter((message) => isWrongAnswer(message.content));
  const wrongNotes = notes.filter((note) => findViolations(`${note.title}\n${note.content}`).length > 0);

  console.log(`Wrong assistant answers to flag: ${wrongMessages.length}`);
  for (const message of wrongMessages) console.log(`  - ${message.id}: ${message.content.replace(/\s+/g, " ").slice(0, 90)}`);
  console.log(`Wrong knowledge notes to archive: ${wrongNotes.length}`);
  for (const note of wrongNotes) console.log(`  - ${note.id}: ${note.title}`);

  if (!apply) return console.log("\nDry run only. Add --apply to make these changes.");
  if (!wrongMessages.length && !wrongNotes.length) return console.log("Nothing to change.");

  console.log(`\nBackup written to ${backupDatabase()}`);
  await db.$transaction(async (transaction) => {
    await transaction.workspaceAiMessage.updateMany({ where: { id: { in: wrongMessages.map((message) => message.id) } }, data: { warning: WARNING, trust: "UNVERIFIED" } });
    for (const note of wrongNotes) {
      await transaction.knowledgeNote.update({ where: { id: note.id }, data: { archived: true, status: "UNVERIFIED", source: "AI" } });
      const exists = await transaction.knowledgeNote.findFirst({ where: { projectId: note.projectId, title: CORRECTED_TITLE } });
      if (!exists) {
        await transaction.knowledgeNote.create({ data: { projectId: note.projectId, title: CORRECTED_TITLE, content: CORRECTED_CONTENT, source: "AI", status: "UNVERIFIED" } });
      }
      await transaction.auditEvent.create({ data: { projectId: note.projectId, action: "KNOWLEDGE_NOTE_ARCHIVED", entity: "knowledge_note", entityId: note.id, details: JSON.stringify({ reason: "Incorrect Moodle guidance" }) } });
    }
  });
  console.log("Done.");
}

main().finally(() => db.$disconnect());
