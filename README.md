# Support Tracker

Internal, project-scoped support workspace built with Next.js, TypeScript, Prisma, and SQLite for local development.

## Run locally

Requirements: Node.js 20.9 or newer and npm. The dev script uses Next.js Webpack mode for reliable Windows development-server file writes.

```powershell
npm install
Copy-Item .env.example .env
```

Set a long, random `BOOTSTRAP_TOKEN` in `.env`, then initialize the database and start the app:

```powershell
npm run db:generate
npm run db:migrate -- --name initial
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Choose **Initial setup** and enter the `BOOTSTRAP_TOKEN` from `.env` to create the first Super Admin. Setup is disabled once an account exists. Keep `.env` private; it is ignored by git.

The SQLite database is stored at `prisma/dev.db`. Back it up with the app stopped. For production or multiple application instances, migrate to PostgreSQL and use a production session store and private object storage.

### Optional demo workspace

For a disposable local demo, stop the dev server and run:

```powershell
npm run db:seed-demo
```

This only runs against a local SQLite database and refuses to overwrite an existing demo account. Demo sign-in:

- Admin: `admin@support-tracker.local` / `DemoAdmin!2026`
- Developer: `developer@support-tracker.local` / `DemoDev!2026`

These are public demo credentials. Never use them outside a local demo.

## Included in this working increment

- One-time Super Admin bootstrap, email/password sign-in, hashed passwords, opaque hashed session tokens, logout, and account activation.
- Server-enforced roles and project membership checks for projects, tickets, team access, comments, knowledge, and Admin-only AI routes.
- Project CRUD with archive, memberships, project roles, categories, and project-scoped text knowledge notes.
- Ticket creation, search, assignment, status/priority/category updates, comments, activity history, and audit events.
- Admin-only ticket investigation conversations, project-scoped note retrieval, clarification-first structured AI responses, source citation validation, and provider usage/latency records.
- A saved, project-wide AI assistant for authenticated team members, restricted to their accessible active projects and grounded in project summaries, tickets, comments, and knowledge notes.
- AI-prepared ticket drafts with a user-confirmed create action, project-role enforcement, and standard ticket activity/audit records.
- Visible pending states and disabled repeat actions for asynchronous forms, buttons, and select-based updates.

## Project-wide AI assistant

The **AI Assistant** workspace section features **SupportMate**, created by Aliyan Siddiqui, a full-stack developer at Meteoric Solutions ([GitHub](https://github.com/Aliyan555-555)), with saved conversations across projects the signed-in team member can access. It uses project summaries, recent tickets and comments, and matching active knowledge notes; project-specific responses include validated source citations. SupportMate provides guidance only about Moodle and technology, distinguishing general technical guidance from verified project facts. Conversation history belongs to its creating user, who can delete individual chats; deleting a chat does not delete tickets or project memories created from it.

Type `@` in the assistant composer to search accessible projects and select one by its project key. Tagged projects are prioritized when retrieving ticket and knowledge-note context.

SupportMate refuses sexual topics and unrelated requests such as entertainment questions with a fixed notice that it can only help with Moodle and technology. The server enforces this response for detected sexual-topic requests and discards generated content, citations, and ticket drafts for requests the model marks out of scope.

Users who can contribute to a project can explicitly ask SupportMate to remember a durable fact for that project. When the project is clear and the request is permitted, SupportMate creates a project knowledge note that will be available in future assistant context and the Knowledge Base. Read-only members cannot create memories.

Before sending a message, the user must consent to sending the message and matching project context to the configured AI provider. The assistant uses the server-side `AI_PROVIDER`, `AI_MODEL`, and `AI_API_KEY` settings described below. Do not send passwords, API keys, personal data, or confidential material to an external provider.

When a conversation identifies a new actionable issue, the assistant asks for missing facts and project selection instead of guessing. When there is enough detail, it presents a ticket draft for review. The user must click **Create ticket**; the app then creates an open ticket with the prepared title, description, priority, and any valid project category. Creation is available only to users who can contribute to that project; read-only members can still discuss issues with the assistant.

## Gemini AI investigation

For local development, the configured model is `gemini-3.5-flash-lite`. A newer model can improve general knowledge but does not guarantee live web updates; Google Search grounding is not enabled. Free-tier usage has limits, availability can change, and Google states that free-tier content may be used to improve its products. Do not send passwords, API keys, personal data, or confidential support content to the free-tier API. Admin investigation requests transmit the ticket description, recent comments, and relevant notes from that same project.

Put a Gemini API key in the server-only `.env` file and restart the app:

```env
AI_PROVIDER="gemini"
AI_MODEL="gemini-3.5-flash-lite"
AI_API_KEY="your-server-side-key"
```

The Gemini adapter uses the native `generateContent` API, structured JSON output, project-scoped note retrieval, validated citations, and usage tracking. When material details are missing, the assistant must ask focused questions and withhold findings and next steps until the Admin responds; it must not invent contacts or project facts. The API key is sent in the `x-goog-api-key` header and is never exposed to the browser. No response is fabricated when configuration is missing.

An OpenAI-compatible provider can be used instead by setting `AI_PROVIDER="openai-compatible"` and configuring `AI_BASE_URL`, `AI_MODEL`, and `AI_API_KEY`.

## Current MVP boundaries

This is the persistent, authenticated core—not yet every phase in the product plan. File upload/document extraction, CSV/PDF import and review, background jobs, SSE streaming, conversation summarization, vector search, duplicate comparison, priority recommendations, split proposals/approvals, notifications, and reporting/usage dashboards remain to be implemented. The current SQLite setup is intended for local development, not production deployment.

## Commands

```powershell
npm run dev
npm run lint
npx tsc --noEmit
npm run build
npm run db:generate
npm run db:migrate
npm run db:deploy
npm run db:seed-demo
```
