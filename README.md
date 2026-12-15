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

## What is included

- One-time Super Admin bootstrap, email/password sign-in with login throttling, hashed passwords and session tokens, logout, and account activation.
- Server-enforced roles and project membership checks.
- Tickets with filters, a board (drag, or a status menu on each card), assignment, comments, activity timeline and file attachments.
- Possible-duplicate suggestions (computed locally), and on request an AI priority/category suggestion and client reply draft. Nothing is applied or sent automatically.
- Overview dashboard with ticket ageing and workload charts, and AI usage for Admins.
- Projects (with Moodle version), memberships, categories and a knowledge base with verified and unverified notes.
- SupportMate AI chat and Admin ticket investigations.

## Project-wide AI assistant

The **AI Assistant** workspace section features **SupportMate**, created by Aliyan Siddiqui, a full-stack developer at Meteoric Solutions ([GitHub](https://github.com/Aliyan555-555)), with saved conversations across projects the signed-in team member can access. It uses project summaries, recent tickets and comments, and matching active knowledge notes; project-specific responses include validated source citations. SupportMate provides guidance only about Moodle and technology, distinguishing general technical guidance from verified project facts. Conversation history belongs to its creating user, who can delete individual chats; deleting a chat does not delete tickets or project memories created from it.

Type `@` in the assistant composer to search accessible projects and select one by its project key. Tagged projects are prioritized when retrieving ticket and knowledge-note context.

SupportMate refuses sexual topics and unrelated requests such as entertainment questions with a fixed notice that it can only help with Moodle and technology. The server enforces this response for detected sexual-topic requests and discards generated content, citations, and ticket drafts for requests the model marks out of scope.

Users who can contribute to a project can ask SupportMate to remember a fact. It only proposes the note; nothing is saved until the user confirms. The note is saved as **unverified** until a project manager or Admin marks it verified.

### Accuracy

- Moodle answers are grounded in a hand-checked reference (`lib/ai/moodle-reference.ts`), then verified notes, tickets and project records. Add a fact there only with its official source.
- A citation is kept only if its quoted words appear in the source. The server labels each answer: verified reference, project record, web docs or **unverified**.
- Known false claims (for example `type1=3` as un-enrol) are blocked, and destructive steps carry a warning.
- No AI system is always right. Test destructive Moodle steps on a staging site.
- Past wrong answers are listed in [docs/ai-chat-review.md](docs/ai-chat-review.md).

Before sending a message, the user must consent to sending the message and matching project context to the configured AI provider. The assistant uses the server-side `AI_PROVIDER`, `AI_MODEL`, and `AI_API_KEY` settings described below. Do not send passwords, API keys, personal data, or confidential material to an external provider.

When a conversation identifies a new actionable issue, the assistant asks for missing facts and project selection instead of guessing. When there is enough detail, it presents a ticket draft for review. The user must click **Create ticket**; the app then creates an open ticket with the prepared title, description, priority, and any valid project category. Creation is available only to users who can contribute to that project; read-only members can still discuss issues with the assistant.

## Gemini AI investigation

For local development, the configured model is `gemini-3.5-flash-lite`. Free-tier usage has limits, availability can change, and Google states that free-tier content may be used to improve its products. Keys, passwords, tokens and email addresses that the app recognises are removed before text is sent, but do not rely on that: do not send personal or confidential data. Attachment contents are never sent.

| Setting | Default | Meaning |
|---|---|---|
| `AI_RATE_PER_MINUTE` | 8 | AI requests per user per minute |
| `AI_DAILY_LIMIT` | 150 | AI requests per user per 24 hours |
| `AI_SEARCH_GROUNDING` | false | Gemini search of official Moodle sites when the reference has no match. The live call has not been verified; leave off. |

Put a Gemini API key in the server-only `.env` file and restart the app:

```env
AI_PROVIDER="gemini"
AI_MODEL="gemini-3.5-flash-lite"
AI_API_KEY="your-server-side-key"
```

The Gemini adapter uses the native `generateContent` API, structured JSON output, project-scoped note retrieval, validated citations, and usage tracking. When material details are missing, the assistant must ask focused questions and withhold findings and next steps until the Admin responds; it must not invent contacts or project facts. The API key is sent in the `x-goog-api-key` header and is never exposed to the browser. No response is fabricated when configuration is missing.

An OpenAI-compatible provider can be used instead by setting `AI_PROVIDER="openai-compatible"` and configuring `AI_BASE_URL`, `AI_MODEL`, and `AI_API_KEY`.

## Attachments

Files are stored in `storage/` (not in git), up to 10 MB each. Allowed: images, PDF, ZIP, DOCX, XLSX, TXT, LOG, CSV and JSON, and the content must match the extension. Back up `storage/` together with the database. Files are not virus scanned.

## Updating an existing install

Stop the running servers, then:

```powershell
npm install
npm run db:deploy
npm run db:generate
npm run build
```

## Current boundaries

Not included: document text extraction, CSV/PDF import, background jobs, streaming replies, vector search, notifications, and an SQA review queue for AI answers. Rate limits are kept in memory for a single process. SQLite is intended for local development, not production.

## Commands

```powershell
npm run dev
npm test
npm run eval:assistant
npm run lint
npx tsc --noEmit
npm run build
npm run db:generate
npm run db:migrate
npm run db:deploy
npm run db:seed-demo
```
