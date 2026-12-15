"""Builds the SQA guide HTML (docs/sqa/Support-Tracker-SQA-Guide.html). Convert to PDF with headless Chrome."""
import html, pathlib

OUT = pathlib.Path(__file__).parent / "Support-Tracker-SQA-Guide.html"
e = html.escape

# Each case: (id, title, preconditions, steps[], expected[])
M = []

def mod(code, name, goal, cases):
    M.append((code, name, goal, cases))

mod("SET", "Initial Setup & Authentication", "Verify the one-time Super Admin bootstrap, sign-in, session and sign-out.", [
 ("SET-01", "Create first Super Admin (happy path)",
  "Empty database. BOOTSTRAP_TOKEN set in .env. App running at http://localhost:3000.",
  ["Open the app; the sign-in screen shows an Initial setup option.", "Choose Initial setup.", "Enter name (2-80 chars), valid email, password of 12+ chars and the BOOTSTRAP_TOKEN.", "Submit."],
  ["Account is created with role Super Admin.", "User is signed in and lands on the Overview dashboard.", "Sidebar shows all items including Team & access and Chat history."]),
 ("SET-02", "Setup is disabled after first account exists",
  "At least one account exists.",
  ["Sign out and reload the sign-in screen."],
  ["Initial setup option is no longer offered; only sign-in is shown."]),
 ("AUTH-01", "Sign in with valid credentials",
  "Active account exists (e.g. admin@support-tracker.local).",
  ["Enter registered email and correct password.", "Click Sign in."],
  ["User lands on workspace Overview.", "Sidebar shows user name and role in the profile block.", "Session cookie support_tracker_session is set (HttpOnly)."]),
 ("AUTH-02", "Session persists across reload",
  "Signed in.",
  ["Reload the browser page (F5).", "Close and re-open the tab on the same URL."],
  ["User remains signed in (session is valid for 14 days)."]),
 ("AUTH-03", "Sign out",
  "Signed in.",
  ["Click the sign-out icon next to the user profile in the sidebar."],
  ["User returns to the sign-in screen.", "Browsing back or reloading does not restore the workspace."]),
 ("AUTH-04", "Deep link / URL state",
  "Signed in.",
  ["Navigate to Tickets, apply a status filter, open a ticket.", "Copy the URL, open it in a new tab."],
  ["Same view, filters and ticket drawer load from the URL."]),
])

mod("TEAM", "Team & Access (Admin)", "Verify staff account management by Super Admin / Admin.", [
 ("TEAM-01", "Open Team & access", "Signed in as Super Admin.",
  ["Click Team & access in the sidebar."],
  ["List of staff users is shown with name, email, role and active state."]),
 ("TEAM-02", "Create a Developer account", "Signed in as Super Admin.",
  ["Click add user.", "Enter name, email, 12+ char password, role Developer.", "Save."],
  ["User appears in the list as active Developer.", "Created user can sign in with the given credentials."]),
 ("TEAM-03", "Create each staff role", "Signed in as Super Admin.",
  ["Repeat TEAM-02 for roles Admin, Project Manager and Viewer."],
  ["All roles are created and listed with the correct role label."]),
 ("TEAM-04", "Change a user's role", "A Developer exists.",
  ["Open the user, change role to Project Manager, save."],
  ["Role updates in the list; on next sign-in the user sees Project Manager permissions."]),
 ("TEAM-05", "Deactivate and reactivate a user", "A Developer exists and is signed in elsewhere.",
  ["Deactivate the user.", "Try to sign in as that user.", "Reactivate the user and sign in again."],
  ["Deactivated user cannot sign in and existing session stops working.", "After reactivation sign-in works."]),
 ("TEAM-06", "Non-admin cannot see Team & access", "Signed in as Developer.",
  ["Inspect the sidebar."],
  ["Team & access and Chat history items are not shown."]),
])

mod("PRJ", "Projects, Members & Categories", "Verify project lifecycle, membership, categories and Moodle version.", [
 ("PRJ-01", "Create a project", "Signed in as Admin/Super Admin.",
  ["Open Projects, click new project.", "Enter name, key (2-10 chars, A-Z0-9, starts with a letter, e.g. MDL1), description, Moodle version (e.g. 4.5), technology tags.", "Save."],
  ["Project appears in the list with the uppercased key and Moodle version.", "Project is available in project selectors."]),
 ("PRJ-02", "Edit project details", "Project exists.",
  ["Open project, change description and Moodle version, save."],
  ["Changes persist after reload."]),
 ("PRJ-03", "Add a member to a project", "Project and a Developer user exist.",
  ["Open project access dialog.", "Select the Developer and role Member.", "Add."],
  ["Developer is listed as a member.", "Developer now sees the project and its tickets."]),
 ("PRJ-04", "Assign Manager and Viewer project roles", "Project and users exist.",
  ["Add a Project Manager with role Manager.", "Add a Viewer with role Viewer."],
  ["Roles display correctly in the member list."]),
 ("PRJ-05", "Change a member's project role", "Member exists.",
  ["Change role from Member to Viewer."],
  ["Role updates; Viewer can read but cannot create or edit tickets in the project."]),
 ("PRJ-06", "Remove a member", "Member exists.",
  ["Remove the member from the project."],
  ["Member no longer sees the project or its tickets."]),
 ("PRJ-07", "Add and remove ticket categories", "Project exists.",
  ["Add category 'Login Issues' (2-80 chars).", "Create a ticket choosing the category.", "Delete an unused category."],
  ["Category is selectable on tickets.", "Deleted category is no longer offered."]),
 ("PRJ-08", "Archive a project", "Project with tickets exists.",
  ["Archive the project."],
  ["Project is marked archived and cannot receive new tickets."]),
])

mod("CLI", "Client Accounts", "Verify admins can create and manage client logins for a project.", [
 ("CLI-01", "Create a client account", "Signed in as Admin; project exists.",
  ["Open the project's client users panel.", "Enter client name, email, password (12+ chars).", "Create."],
  ["Client is listed under the project as active.", "Client can sign in and sees only the Client Portal."]),
 ("CLI-02", "Reset a client password", "Client exists.",
  ["Set a new password for the client.", "Sign in as client with the new password."],
  ["Old password is rejected; new password works."]),
 ("CLI-03", "Deactivate / reactivate a client", "Client exists.",
  ["Deactivate the client and attempt sign-in.", "Reactivate."],
  ["Deactivated client cannot sign in; reactivated client can."]),
])

mod("TKT", "Tickets", "Verify the full ticket lifecycle: create, find, update, collaborate.", [
 ("TKT-01", "Create a ticket", "Signed in as Developer/Manager/Admin with project access.",
  ["Open All tickets > New ticket.", "Select project, enter title (3+ chars), description, priority High, optional category and assignee.", "Submit."],
  ["Ticket is created with status Open and an auto key such as MDL1-1.", "Ticket appears in the list and Overview counts.", "Timeline shows a created event."]),
 ("TKT-02", "Possible duplicate suggestions", "Ticket with similar title exists.",
  ["Start a new ticket and type a title similar to an existing ticket."],
  ["A list of similar tickets is suggested; the user may continue creating the ticket."]),
 ("TKT-03", "List, filter and search", "Several tickets exist.",
  ["Filter by status, priority, assignee and project.", "Type a ticket key or title word in the top search box."],
  ["List narrows to matching tickets; clearing filters restores the list."]),
 ("TKT-04", "My tickets", "Tickets assigned to the signed-in user.",
  ["Open My tickets."],
  ["Only tickets assigned to the user are shown; sidebar badge shows open count."]),
 ("TKT-05", "Open ticket drawer and edit fields", "Signed in as Admin/Manager.",
  ["Open a ticket.", "Edit title, description, priority, category and assignee; save each."],
  ["Changes persist and appear in the activity timeline with actor and time."]),
 ("TKT-06", "Move through statuses", "Ticket open; user may change status.",
  ["Change status: Open > In progress > Needs info > Blocked > Testing > Resolved > Closed."],
  ["Each change is saved and logged in the timeline.", "Resolved/Closed tickets no longer count as open."]),
 ("TKT-07", "Board view", "Tickets in several statuses.",
  ["Switch to Board.", "Drag a card to another column, or use the status menu on the card."],
  ["Ticket status changes and the card shows in the new column."]),
 ("TKT-08", "Developer updates status of assigned ticket", "Signed in as Developer; ticket assigned to them.",
  ["Open the ticket and change status to In progress."],
  ["Status updates. Other fields (title, priority, assignee) are read-only for Developers."]),
 ("TKT-09", "Add a comment", "Ticket accessible to the user.",
  ["Type a comment (1-10000 chars) and post."],
  ["Comment shows with author and time in the timeline."]),
 ("TKT-10", "Upload an attachment", "Ticket accessible; a PNG/PDF under 10 MB.",
  ["In the ticket drawer attach the file."],
  ["File is listed with name and size.", "Clicking it downloads/opens the same file."]),
 ("TKT-11", "Delete an attachment", "Attachment exists.",
  ["Delete the attachment."],
  ["Attachment is removed from the list."]),
 ("TKT-12", "Smart help (AI suggestion)", "AI provider configured; user consented.",
  ["Open a ticket and request smart help.", "Review the suggested priority/category and client reply draft."],
  ["Suggestions display; nothing is applied or sent automatically.", "AI usage is recorded."]),
 ("TKT-13", "AI investigation (Admin)", "AI provider configured; signed in as Admin.",
  ["Open a ticket and start an AI investigation.", "Answer any follow-up questions asked."],
  ["Investigation panel shows findings and next steps with evidence citations.", "Conversation is saved against the ticket."]),
 ("TKT-14", "Viewer is read-only", "Signed in as Viewer.",
  ["Open the tickets list and a ticket."],
  ["Ticket details are visible; create, edit, comment and attach actions are not available."]),
])

mod("KB", "Knowledge Base", "Verify project notes and verification workflow.", [
 ("KB-01", "Create a note", "Signed in as Admin/Manager/Member.",
  ["Open Knowledge base, choose project, new note.", "Enter title and content, save."],
  ["Note is listed for the project."]),
 ("KB-02", "Verify a note", "Unverified note exists; signed in as Manager/Admin.",
  ["Mark the note as Verified."],
  ["Status changes to Verified; verified notes are prioritised by the AI assistant."]),
 ("KB-03", "Edit and archive a note", "Note exists.",
  ["Edit content and save.", "Archive the note."],
  ["Edit persists; archived note disappears from the list."]),
 ("KB-04", "Mark a note client-visible", "Verified note; Admin.",
  ["Toggle client visible."],
  ["Note content can be used in answers to clients in the Client Portal."]),
])

mod("AI", "SupportMate AI Assistant", "Verify team AI chat, consent, citations, ticket drafts and memory.", [
 ("AI-01", "First message with consent", "AI configured; signed in as team member.",
  ["Open SupportMate AI.", "Accept the data-sharing consent.", "Ask a Moodle question, e.g. how to reset a user's password."],
  ["An answer is returned with a trust label (verified reference, project record, web docs or unverified).", "Conversation is saved in history."]),
 ("AI-02", "Tag a project with @", "Project exists.",
  ["Type @ in the composer and select a project by key.", "Ask about a known issue in that project."],
  ["Answer prioritises the tagged project's tickets/notes and cites them."]),
 ("AI-03", "Create a ticket from chat", "Signed in as contributor.",
  ["Describe a new issue; answer the assistant's questions.", "When a ticket draft appears, review and click Create ticket."],
  ["An open ticket is created with the drafted title, description, priority and category.", "Chat message shows the ticket key."]),
 ("AI-04", "Remember a fact", "Signed in as contributor.",
  ["Ask the assistant to remember a fact.", "Confirm the proposed note."],
  ["Note is saved to the knowledge base as Unverified."]),
 ("AI-05", "Out-of-scope request refused", "Chat open.",
  ["Ask an unrelated entertainment question."],
  ["Assistant replies with the fixed notice that it can only help with Moodle and technology."]),
 ("AI-06", "Delete own chat", "At least one chat.",
  ["Delete a conversation from the list."],
  ["Chat disappears for the user; tickets created from it remain."]),
 ("AI-07", "Rate limit feedback", "Rate limit configured.",
  ["Send messages quickly beyond the per-minute limit."],
  ["A clear message asks the user to wait; no crash."]),
])

mod("CH", "Chat History & Client Draft Review (Admin)", "Verify oversight of chats and approval of client tickets.", [
 ("CH-01", "View chat history", "Chats exist; Admin.",
  ["Open Chat history."],
  ["Team and client chats are listed; opening one shows the messages read-only."]),
 ("CH-02", "Approve a client draft", "A client chat has a PENDING draft.",
  ["Open the draft, edit title/description/priority if needed, click Approve."],
  ["A ticket is created in the project reported by the client.", "Draft status becomes Approved; client portal shows the ticket key."]),
 ("CH-03", "Dismiss a client draft", "Pending draft exists.",
  ["Click Dismiss."],
  ["Draft status becomes Dismissed; no ticket is created."]),
])

mod("CP", "Client Portal", "Verify the client-facing experience.", [
 ("CP-01", "Client sign-in lands on portal", "Client account exists.",
  ["Sign in as the client."],
  ["Client Portal shows the project name and chat; staff navigation is not shown."]),
 ("CP-02", "Chat and raise a request", "Client signed in.",
  ["Click New chat and describe a problem.", "Answer the assistant's follow-up questions."],
  ["A request draft is prepared for the support team and the client is told it awaits review."]),
 ("CP-03", "Track request status", "Draft approved by admin.",
  ["Reopen the client chat."],
  ["Ticket key and status are visible to the client."]),
 ("CP-04", "Client isolation", "Client signed in.",
  ["Try opening staff URLs or other projects (e.g. /?view=tickets)."],
  ["Client only sees their own project and chats; staff data is not exposed."]),
])

mod("OV", "Overview & Usage", "Verify the dashboard.", [
 ("OV-01", "Dashboard loads", "Tickets exist.",
  ["Open Overview."],
  ["Ticket ageing and workload charts render with counts that match the ticket list."]),
 ("OV-02", "AI usage (Admin)", "AI used at least once; Admin.",
  ["View the AI usage section on Overview."],
  ["Requests and token usage are shown."]),
])

mod("SEC", "Access Control (Happy Boundaries)", "Confirm permitted actions succeed and limits are respected for each role.", [
 ("SEC-01", "Role capability matrix", "One user of each role.",
  ["Sign in as each role and attempt: create project, add members, create ticket, edit ticket, change status, comment."],
  ["Results match the role matrix in section 4."]),
 ("SEC-02", "Project isolation", "Two projects; Developer in project A only.",
  ["Sign in as the Developer and search for tickets of project B."],
  ["Project B tickets and notes are not visible."]),
])

E2E = [
 ("E2E-01", "Support lifecycle (staff)",
  ["Super Admin signs in, creates project MDL1 with a category.", "Creates a Developer and adds them as Member.", "Creates a ticket assigned to the Developer.", "Developer signs in, moves ticket to In progress, comments, attaches a log file.", "Developer sets status to Testing, then Admin sets Resolved and Closed."],
  ["All steps succeed and the timeline shows every event in order; Overview counts update."]),
 ("E2E-02", "Client request to resolution",
  ["Admin creates a client for MDL1.", "Client signs in, chats and a draft is created.", "Admin approves the draft in Chat history.", "Developer works the resulting ticket to Resolved.", "Client reopens the chat and sees the updated status."],
  ["Client request becomes a ticket and the client can follow its progress."]),
 ("E2E-03", "Knowledge-assisted answer",
  ["Manager creates and verifies a note about a known fix.", "Developer asks SupportMate about the same issue with @MDL1.", "Developer creates a ticket from the chat."],
  ["Answer cites the verified note; ticket is created after explicit confirmation."]),
]

CSS = """
@page { size: A4; margin: 18mm 14mm 18mm 14mm; }
body { font-family: Segoe UI, Arial, sans-serif; font-size: 10pt; color:#1b2430; line-height:1.4 }
h1 { font-size: 22pt; color:#143a6b; margin:0 0 4px } h2 { font-size:15pt; color:#143a6b; border-bottom:2px solid #143a6b; padding-bottom:3px; margin-top:22px; page-break-after:avoid }
h3 { font-size:11.5pt; margin:14px 0 4px; color:#1d4f91; page-break-after:avoid }
table { border-collapse:collapse; width:100%; margin:6px 0 10px; page-break-inside:auto } tr { page-break-inside:avoid }
th,td { border:1px solid #b9c3d0; padding:4px 6px; vertical-align:top; text-align:left } th { background:#e7eef8 }
.cover { text-align:center; padding-top:70mm; page-break-after:always } .cover p { font-size:12pt; color:#445 }
.tc { page-break-inside:avoid; margin:8px 0 }
.tc td.k { width:20%; background:#f3f6fa; font-weight:600 } .tc th { background:#143a6b; color:#fff }
ol,ul { margin:0; padding-left:16px } .res td { height:16px }
.pb { page-break-before:always } .small { font-size:8.5pt; color:#555 }
"""

def case_table(c):
    cid, title, pre, steps, exp = c
    ol = "".join(f"<li>{e(s)}</li>" for s in steps)
    ul = "".join(f"<li>{e(s)}</li>" for s in exp)
    return (f'<table class="tc"><tr><th colspan="4">{cid} &mdash; {e(title)}</th></tr>'
            f'<tr><td class="k">Preconditions</td><td colspan="3">{e(pre)}</td></tr>'
            f'<tr><td class="k">Steps</td><td colspan="3"><ol>{ol}</ol></td></tr>'
            f'<tr><td class="k">Expected result</td><td colspan="3"><ul>{ul}</ul></td></tr>'
            f'<tr><td class="k">Actual / Evidence</td><td style="width:40%">&nbsp;</td><td class="k" style="width:12%">Result</td><td>&#9744; Pass &#9744; Fail &#9744; Blocked</td></tr></table>')

total = sum(len(m[3]) for m in M) + len(E2E)
h = [f"<html><head><meta charset='utf-8'><title>Support Tracker SQA Guide</title><style>{CSS}</style></head><body>"]
h.append(f"""<div class="cover"><h1>Support Tracker</h1><h1 style="font-size:17pt">SQA Test Guide &amp; Happy-Flow Test Cases</h1>
<p>Full system functional happy-path verification</p><p>Version 1.0 &nbsp;|&nbsp; Prepared 2026-12-15</p><p>Build: branch feat/ai-accuracy-ui &nbsp;|&nbsp; Next.js 16.4.6</p><p>{total} test cases: {total-len(E2E)} in {len(M)} modules + {len(E2E)} end-to-end scenarios</p></div>""")

h.append("<h2>Contents</h2><ol>"
 "<li>Purpose and scope</li><li>Test environment and setup</li><li>Test accounts and data</li><li>Roles and permissions matrix</li>"
 "<li>Entry and exit criteria</li><li>How to execute and record results</li><li>Test cases by module</li><li>End-to-end scenarios</li>"
 "<li>Defect reporting template</li><li>Execution summary and sign-off</li></ol>")

h.append("<h2>1. Purpose and Scope</h2><p>This guide lets a QA engineer verify that every main feature of Support Tracker works under normal (happy-path) use. "
 "Support Tracker is a project-scoped support workspace for Moodle support teams: tickets, boards, knowledge base, projects and members, a SupportMate AI assistant, admin chat oversight and a client portal.</p>"
 "<p><b>In scope:</b> authentication, team and project administration, client accounts, tickets (lifecycle, comments, attachments, board, duplicates, AI help), knowledge base, SupportMate chat, chat history and draft approval, client portal, dashboard.</p>"
 "<p><b>Out of scope for this guide:</b> negative/security testing, load and performance testing, penetration testing, browser-compat matrix beyond the primary browser. Automated tests exist separately (<code>npm test</code>).</p>")

h.append("<h2>2. Test Environment and Setup</h2><table><tr><th>Item</th><th>Value</th></tr>"
 "<tr><td>URL</td><td>http://localhost:3000</td></tr><tr><td>Start</td><td><code>npm install</code>, copy <code>.env.example</code> to <code>.env</code>, set BOOTSTRAP_TOKEN, <code>npm run db:generate</code>, <code>npm run db:migrate</code>, <code>npm run dev</code></td></tr>"
 "<tr><td>Database</td><td>SQLite (prisma/dev.db). Use a fresh copy for SET cases; optional demo data: <code>npm run db:seed-demo</code></td></tr>"
 "<tr><td>AI</td><td>AI_PROVIDER, AI_MODEL, AI_API_KEY in .env (Gemini default). AI cases (TKT-12, TKT-13, AI-*, CP-02) need a working key.</td></tr>"
 "<tr><td>Browser</td><td>Latest Chrome or Edge, desktop resolution plus one mobile-width check</td></tr>"
 "<tr><td>Files</td><td>Sample PNG, PDF, LOG/TXT files under 10 MB. Allowed types: png, jpg, jpeg, gif, webp, pdf, zip, docx, xlsx, txt, log, csv, json</td></tr></table>")

h.append("<h2>3. Test Accounts and Data</h2><table><tr><th>Account</th><th>Role</th><th>Source</th></tr>"
 "<tr><td>admin@support-tracker.local / DemoAdmin!2026</td><td>Admin</td><td>Demo seed (local only)</td></tr>"
 "<tr><td>developer@support-tracker.local / DemoDev!2026</td><td>Developer</td><td>Demo seed (local only)</td></tr>"
 "<tr><td>Super Admin</td><td>Super Admin</td><td>Created in SET-01</td></tr>"
 "<tr><td>Project Manager, Viewer, Client</td><td>PM / Viewer / Client</td><td>Created in TEAM-03 and CLI-01</td></tr></table>"
 "<p class='small'>Demo credentials are public and must never be used outside a local test environment. Passwords need 12+ characters.</p>")

h.append("<h2>4. Roles and Permissions Matrix</h2><table><tr><th>Capability</th><th>Super Admin</th><th>Admin</th><th>Project Mgr</th><th>Developer</th><th>Viewer</th><th>Client</th></tr>"
 "<tr><td>Team &amp; access, Chat history</td><td>Yes</td><td>Yes</td><td>No</td><td>No</td><td>No</td><td>No</td></tr>"
 "<tr><td>Create project</td><td>Yes</td><td>Yes</td><td>No</td><td>No</td><td>No</td><td>No</td></tr>"
 "<tr><td>Manage project members/notes</td><td>Yes</td><td>Member projects</td><td>Managed projects</td><td>No</td><td>No</td><td>No</td></tr>"
 "<tr><td>Create tickets / comment</td><td>Yes</td><td>Yes</td><td>Yes (member)</td><td>Yes (member)</td><td>No</td><td>Via portal chat</td></tr>"
 "<tr><td>Edit ticket fields</td><td>Yes</td><td>Yes</td><td>Managed projects</td><td>No</td><td>No</td><td>No</td></tr>"
 "<tr><td>Change ticket status</td><td>Yes</td><td>Yes</td><td>Managed projects</td><td>Assigned only</td><td>No</td><td>No</td></tr>"
 "<tr><td>SupportMate AI</td><td>Yes</td><td>Yes</td><td>Yes</td><td>Yes</td><td>Discuss only</td><td>Portal chat</td></tr></table>")

h.append("<h2>5. Entry and Exit Criteria</h2><p><b>Entry:</b> build deploys without errors; migrations applied; .env configured; test accounts ready; AI key available for AI cases.</p>"
 "<p><b>Exit:</b> 100% of cases executed; all happy-path cases pass; no open Critical/High defects; any Medium/Low defects have an agreed fix plan; sign-off recorded in section 10.</p>")

h.append("<h2>6. How to Execute and Record Results</h2><ol><li>Run modules in order (SET first, because later cases depend on its accounts).</li>"
 "<li>For each case follow the steps exactly and compare with the expected result.</li><li>Mark Pass, Fail or Blocked and note evidence (screenshot, ticket key, time).</li>"
 "<li>Log every failure using the defect template in section 9 and re-test after the fix.</li><li>Record totals in section 10.</li></ol>")

h.append("<h2 class='pb'>7. Test Cases by Module</h2>")
for code, name, goal, cases in M:
    h.append(f"<h3>{code} &mdash; {e(name)} ({len(cases)} cases)</h3><p class='small'>{e(goal)}</p>")
    for c in cases:
        h.append(case_table(c))

h.append("<h2 class='pb'>8. End-to-End Scenarios</h2>")
for cid, title, steps, exp in E2E:
    h.append(case_table((cid, title, "Clean environment, AI configured.", steps, exp)))

h.append("""<h2>9. Defect Reporting Template</h2><table>
<tr><td class="k">Defect ID / Title</td><td>&nbsp;</td></tr><tr><td class="k">Test case ID</td><td>&nbsp;</td></tr>
<tr><td class="k">Severity</td><td>&#9744; Critical &#9744; High &#9744; Medium &#9744; Low</td></tr>
<tr><td class="k">Environment / build</td><td>&nbsp;</td></tr><tr><td class="k">Steps to reproduce</td><td style="height:50px">&nbsp;</td></tr>
<tr><td class="k">Expected vs actual</td><td style="height:40px">&nbsp;</td></tr><tr><td class="k">Evidence</td><td>&nbsp;</td></tr></table>""")

h.append("<h2>10. Execution Summary and Sign-off</h2><table><tr><th>Module</th><th>Total</th><th>Pass</th><th>Fail</th><th>Blocked</th></tr>")
for code, name, goal, cases in M:
    h.append(f"<tr><td>{code} {e(name)}</td><td>{len(cases)}</td><td></td><td></td><td></td></tr>")
h.append(f"<tr><td>End-to-end</td><td>{len(E2E)}</td><td></td><td></td><td></td></tr><tr><th>Total</th><th>{total}</th><th></th><th></th><th></th></tr></table>")
h.append("<table><tr><th>Role</th><th>Name</th><th>Signature</th><th>Date</th></tr><tr><td>SQA Engineer</td><td></td><td></td><td></td></tr><tr><td>Dev Lead</td><td></td><td></td><td></td></tr><tr><td>Product Owner</td><td></td><td></td><td></td></tr></table></body></html>")

OUT.write_text("".join(h), encoding="utf-8")
print(OUT, total)
