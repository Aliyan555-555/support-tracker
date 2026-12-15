-- CreateTable
CREATE TABLE "ClientDraft" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "conversationId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
    "category" TEXT,
    "aiWritten" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "ticketId" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ClientDraft_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "WorkspaceAiConversation" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ClientDraft_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ClientDraft_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket" ("id") ON DELETE SET NULL ON UPDATE CASCADE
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
    "clientVisible" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "KnowledgeNote_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_KnowledgeNote" ("archived", "content", "createdAt", "id", "projectId", "source", "status", "title", "updatedAt") SELECT "archived", "content", "createdAt", "id", "projectId", "source", "status", "title", "updatedAt" FROM "KnowledgeNote";
DROP TABLE "KnowledgeNote";
ALTER TABLE "new_KnowledgeNote" RENAME TO "KnowledgeNote";
CREATE INDEX "KnowledgeNote_projectId_archived_idx" ON "KnowledgeNote"("projectId", "archived");
CREATE TABLE "new_WorkspaceAiConversation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT 'New chat',
    "projectId" TEXT,
    "deletedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "WorkspaceAiConversation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "WorkspaceAiConversation_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_WorkspaceAiConversation" ("createdAt", "id", "title", "updatedAt", "userId") SELECT "createdAt", "id", "title", "updatedAt", "userId" FROM "WorkspaceAiConversation";
DROP TABLE "WorkspaceAiConversation";
ALTER TABLE "new_WorkspaceAiConversation" RENAME TO "WorkspaceAiConversation";
CREATE INDEX "WorkspaceAiConversation_userId_updatedAt_idx" ON "WorkspaceAiConversation"("userId", "updatedAt");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "ClientDraft_conversationId_key" ON "ClientDraft"("conversationId");

-- CreateIndex
CREATE UNIQUE INDEX "ClientDraft_ticketId_key" ON "ClientDraft"("ticketId");

-- CreateIndex
CREATE INDEX "ClientDraft_status_updatedAt_idx" ON "ClientDraft"("status", "updatedAt");

