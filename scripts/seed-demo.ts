import { loadEnvConfig } from "@next/env";
import { hash } from "bcryptjs";
import { PrismaClient } from "@prisma/client";

loadEnvConfig(process.cwd());

const databaseUrl = process.env.DATABASE_URL;
if (process.env.NODE_ENV === "production" || !databaseUrl?.startsWith("file:")) {
  throw new Error("Demo seeding is permitted only with a local SQLite database outside production.");
}

const db = new PrismaClient();
const adminEmail = "admin@support-tracker.local";
const developerEmail = "developer@support-tracker.local";

async function seedDemo() {
  const existingDemoAccounts = await db.user.count({
    where: { email: { in: [adminEmail, developerEmail] } },
  });
  if (existingDemoAccounts > 0) {
    throw new Error("Demo accounts already exist. Refusing to reset their passwords or overwrite workspace data.");
  }
  if (await db.project.findUnique({ where: { key: "DEMO" }, select: { id: true } })) {
    throw new Error("The DEMO project key is already in use.");
  }

  const adminPasswordHash = await hash("DemoAdmin!2026", 12);
  const developerPasswordHash = await hash("DemoDev!2026", 12);

  await db.$transaction(async (transaction) => {
    const admin = await transaction.user.create({
      data: { name: "Demo Admin", email: adminEmail, passwordHash: adminPasswordHash, role: "SUPER_ADMIN" },
    });
    const developer = await transaction.user.create({
      data: { name: "Demo Developer", email: developerEmail, passwordHash: developerPasswordHash, role: "DEVELOPER" },
    });
    const project = await transaction.project.create({
      data: {
        name: "Moodle LMS",
        key: "DEMO",
        description: "Example project for trying Support Tracker workflows.",
        technologyTags: JSON.stringify(["Moodle", "PHP", "PostgreSQL"]),
        nextTicketNumber: 2,
        members: {
          create: [
            { userId: admin.id, role: "MANAGER" },
            { userId: developer.id, role: "MEMBER" },
          ],
        },
        categories: { create: [{ name: "Bug" }, { name: "Data issue" }, { name: "Question" }] },
        knowledgeNotes: {
          create: [{
            title: "Demo troubleshooting notes",
            content: "When investigating course completion, first compare the activity completion rule with the course completion condition. Record the affected course, activity, expected completion state, actual state, and the most recent cron run. Treat this note as example guidance, not a confirmed root cause.",
          }],
        },
      },
    });
    const ticket = await transaction.ticket.create({
      data: {
        projectId: project.id,
        key: "DEMO-0001",
        title: "Course completion not updating after quiz attempt",
        description: "A learner completed the quiz, but the activity completion indicator is still incomplete. Expected: the activity is marked complete after a passing attempt. Actual: the course page still shows incomplete. This is sample data for trying assignment, status updates, comments, and Admin investigation.",
        status: "IN_PROGRESS",
        priority: "HIGH",
        category: "Bug",
        reporterId: admin.id,
        assigneeId: developer.id,
        comments: {
          create: [{
            authorId: developer.id,
            body: "Demo update: checked the activity completion settings. We still need the course ID and a recent cron log before confirming a cause.",
          }],
        },
        events: {
          create: [
            { actorId: admin.id, action: "TICKET_CREATED", details: JSON.stringify({ key: "DEMO-0001", demo: true }) },
            { actorId: admin.id, action: "TICKET_ASSIGNED", details: JSON.stringify({ assigneeId: developer.id }) },
          ],
        },
      },
    });
    await transaction.auditEvent.create({
      data: {
        actorId: admin.id,
        projectId: project.id,
        action: "DEMO_WORKSPACE_SEEDED",
        entity: "ticket",
        entityId: ticket.id,
      },
    });
  });

  console.log("Created a local demo workspace.");
  console.log(`Admin: ${adminEmail} / DemoAdmin!2026`);
  console.log(`Developer: ${developerEmail} / DemoDev!2026`);
  console.log("Demo credentials are for local testing only. Do not deploy or reuse them in production.");
}

seedDemo()
  .catch((error: unknown) => {
    console.error("Could not seed the local demo workspace.", error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
