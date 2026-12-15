-- CreateTable
CREATE TABLE "Attachment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ticketId" TEXT NOT NULL,
    "uploaderId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Attachment_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Attachment_uploaderId_fkey" FOREIGN KEY ("uploaderId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_KnowledgeNote" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'VERIFIED',
    "source" TEXT NOT NULL DEFAULT 'HUMAN',
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "KnowledgeNote_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_KnowledgeNote" ("archived", "content", "createdAt", "id", "projectId", "title", "updatedAt") SELECT "archived", "content", "createdAt", "id", "projectId", "title", "updatedAt" FROM "KnowledgeNote";
DROP TABLE "KnowledgeNote";
ALTER TABLE "new_KnowledgeNote" RENAME TO "KnowledgeNote";
CREATE INDEX "KnowledgeNote_projectId_archived_idx" ON "KnowledgeNote"("projectId", "archived");
CREATE TABLE "new_Project" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "technologyTags" TEXT NOT NULL DEFAULT '[]',
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "nextTicketNumber" INTEGER NOT NULL DEFAULT 1,
    "moodleVersion" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_Project" ("archived", "createdAt", "description", "id", "key", "name", "nextTicketNumber", "technologyTags", "updatedAt") SELECT "archived", "createdAt", "description", "id", "key", "name", "nextTicketNumber", "technologyTags", "updatedAt" FROM "Project";
DROP TABLE "Project";
ALTER TABLE "new_Project" RENAME TO "Project";
CREATE UNIQUE INDEX "Project_key_key" ON "Project"("key");
CREATE TABLE "new_WorkspaceAiMessage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "conversationId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "citations" TEXT NOT NULL DEFAULT '[]',
    "ticketDraft" TEXT,
    "memoryDraft" TEXT,
    "memoryNoteId" TEXT,
    "trust" TEXT NOT NULL DEFAULT '',
    "warning" TEXT,
    "createdTicketId" TEXT,
    "createdTicketKey" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WorkspaceAiMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "WorkspaceAiConversation" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_WorkspaceAiMessage" ("citations", "content", "conversationId", "createdAt", "createdTicketId", "createdTicketKey", "id", "role", "ticketDraft") SELECT "citations", "content", "conversationId", "createdAt", "createdTicketId", "createdTicketKey", "id", "role", "ticketDraft" FROM "WorkspaceAiMessage";
DROP TABLE "WorkspaceAiMessage";
ALTER TABLE "new_WorkspaceAiMessage" RENAME TO "WorkspaceAiMessage";
CREATE INDEX "WorkspaceAiMessage_conversationId_createdAt_idx" ON "WorkspaceAiMessage"("conversationId", "createdAt");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "Attachment_storageKey_key" ON "Attachment"("storageKey");

-- CreateIndex
CREATE INDEX "Attachment_ticketId_createdAt_idx" ON "Attachment"("ticketId", "createdAt");

