# SupportMate chat review

Reviewed: the assistant conversations and ticket investigations stored in `prisma/dev.db`, checked against the Moodle 5.0 documentation on 2026-12-03.

## Action for SQA

Any user uploaded with `type1=3` may now hold the **Non-editing teacher** role in that course. Check those courses and correct the roles. Test the correction on a staging site first.

## Wrong answers and corrections

| # | What was asked | What SupportMate said | What is correct | Source |
|---|---|---|---|---|
| 1 | Fully un-enrol a user from one course by CSV | `type1 = 3` means un-enrol | `type1` sets the **role**: 1 = default course role, 2 = Teacher, 3 = Non-editing teacher. It never un-enrols. | [Upload users](https://docs.moodle.org/500/en/Upload_users) |
| 2 | What the `type1` values mean | 1 = enrol, 2 = suspend, 3 = un-enrol | Same as above. Suspension is `enrolstatus1 = 1`. | [Upload users](https://docs.moodle.org/500/en/Upload_users) |
| 3 | All columns, and whether it works for manual enrolments | `type1 = 3` removes the user however they were enrolled | Upload users has no per-course un-enrol column. | [Upload users](https://docs.moodle.org/500/en/Upload_users) |
| 4 | "Save this" to project memory | Saved the false claim as a knowledge note, then cited that note as proof | The note is archived. AI memories now need confirmation and start as unverified. | |
| 5 | "I did it and it did not un-enrol" | Blamed upload type, headers and encoding | The column does not do this at all. | [Upload users](https://docs.moodle.org/500/en/Upload_users) |
| 6 | "Does type 3 change the user's role?" | No, it only un-enrols | Yes. It assigns the Non-editing teacher role. The SQA observation was right. | [Upload users](https://docs.moodle.org/500/en/Upload_users) |
| 7 | Pasted the earlier answer and asked to verify | "Yes, it works, also for manual enrolments" | It confirmed its own invention. | |
| 8 | Which columns suspend a user | `type1 = 3` | `username,course1,enrolstatus1` with `enrolstatus1 = 1`; `0` reactivates. | [Upload users](https://docs.moodle.org/500/en/Upload_users) |
| 9 | Which Moodle version the steps are for | "5.3+", citing a ticket and the saved note | Neither record supports the steps. Citations now need a quote that really appears in the source. | |
| 10 | Ticket investigation about suspended enrolments | Stated that complete un-enrolment removes course records and completion history | Grade history is kept and can be recovered on re-enrolment. Test the effect on completion records on staging. | [Unenrolment](https://docs.moodle.org/500/en/Unenrolment) |

## How to un-enrol (correct methods)

- **Suspend** (keeps the enrolment and records): Upload users, "Update existing users only", columns `username,course1,enrolstatus1`.
- **Un-enrol selected users:** course Participants page, select users, "Delete selected user enrolments". Manual and self enrolments only.
- **Un-enrol in bulk by file:** Flat file (CSV) enrolment plugin, `del,role,useridnumber,courseidnumber`. Its effect depends on the plugin's "Unenrolment action" setting. See [Flat file](https://docs.moodle.org/500/en/Flat_file).

## What was changed in the database

`scripts/fix-ai-data.ts --apply` was run on `prisma/dev.db` after a backup. Nothing was deleted.

- 12 assistant messages now show a warning.
- The wrong note "Complete Course Un-enrollment via CSV" is archived.
- A corrected note was added as **unverified**. A project manager should check it and mark it verified.

Row 10 is an investigation reply and is not flagged by the script.

## Live re-check

`npm run eval:assistant` replays the main questions against the configured model. On 2026-12-03 with `gemini-3.5-flash-lite` and web search off, 7 of 7 checks passed. A passing run covers those questions only; it does not guarantee other answers.
