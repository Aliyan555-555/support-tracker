/**
 * Hand-maintained Moodle facts. Every statement here was taken from the linked official page.
 * Do not add a fact without a source. `unverified` lists what the sources do not state.
 */
export type ReferenceEntry = {
  id: string;
  title: string;
  versions: string;
  /** Lower-case words and phrases that make this entry relevant. */
  keywords: string[];
  facts: string[];
  unverified?: string[];
  url: string;
  verifiedOn: string;
};

const DOCS = "https://docs.moodle.org/500/en";
const VERIFIED_ON = "2026-12-03";

export const MOODLE_REFERENCE: ReferenceEntry[] = [
  {
    id: "M-UPLOAD-USERS",
    title: "Upload users: CSV columns",
    versions: "Moodle 5.0 docs",
    keywords: ["upload users", "csv", "file", "columns", "column", "type1", "role1", "course1", "bulk", "enrol", "format"],
    facts: [
      "Menu: Site administration > Users > Accounts > Upload users.",
      "Identification fields are username,firstname,lastname,email.",
      "Enrolment columns are course1, type1, role1, group1, enroltimestart1, enrolperiod1 and enrolstatus1. The number suffix is required.",
      "course1 is the course shortname.",
      "type1 sets the ROLE used for the enrolment: 1 = default course role, 2 = legacy Teacher, 3 = legacy Non-editing Teacher. type1 never suspends and never un-enrols.",
      "role1 is a role shortname or id. If it is left out, the default course role is used, normally student.",
      "enrolstatus1 = 1 suspends the user in that course. enrolstatus1 = 0 reactivates. Blank means active.",
      "Upload type options: Add new only, skip existing users; Add all, append number to usernames if needed; Add new and update existing users; Update existing users only.",
      "A preview screen is shown before you click Upload users.",
      "Course enrolment through Upload users uses manual enrolment only. If manual enrolment is disabled in a course, no enrolment is done.",
    ],
    url: `${DOCS}/Upload_users`,
    verifiedOn: VERIFIED_ON,
  },
  {
    id: "M-SUSPEND",
    title: "Suspend a user in one course (keeps records)",
    versions: "Moodle 5.0 docs",
    keywords: ["suspend", "suspension", "suspended", "deactivate", "inactive", "enrolstatus1", "reactivate"],
    facts: [
      "To suspend a user in one course by CSV, use Upload users with Upload type 'Update existing users only' and the columns username,course1,enrolstatus1.",
      "enrolstatus1 = 1 suspends the course enrolment. enrolstatus1 = 0 reactivates it.",
      "CSV example:\nusername,course1,enrolstatus1\nstudent1,COURSE_SHORTNAME,1",
      "The 'suspended' column (without a number) is different: it suspends the whole site account and prevents login.",
    ],
    url: `${DOCS}/Upload_users`,
    verifiedOn: VERIFIED_ON,
  },
  {
    id: "M-UNENROL",
    title: "Un-enrol users from a course: supported methods",
    versions: "Moodle 5.0 docs and 5.0 source language strings",
    keywords: ["unenrol", "unenroll", "unenrolment", "unenrollment", "remove", "delete enrolment", "participants", "nikalna", "hatana"],
    facts: [
      "Upload users CSV has no column that un-enrols a user from a single course. Never present type1 or any Upload users value as an un-enrol command.",
      "The column deleted = 1 deletes the whole site account (every course), not one enrolment.",
      "Participants page: select users, then use the dropdown below the participant list: 'Delete selected user enrolments'. Only manually enrolled or self-enrolled users can be bulk edited or deleted this way.",
      "Flat file (CSV) enrolment plugin supports a 'del' operation for bulk un-enrolment (see the Flat file entry).",
      "When a user is unenrolled their grade history is not deleted. Old grades can be recovered with 'Recover user's old grades if possible' on re-enrolment.",
      "After unenrolment users do not normally retain data in the gradebook; forum subscriptions reset and grade-based activity completion may have its completion date reset.",
      "If records must stay visible, suspend the enrolment instead of un-enrolling.",
    ],
    unverified: ["Exact effect of unenrolment on course completion records: test on a staging copy before doing it for real users."],
    url: `${DOCS}/Unenrolment`,
    verifiedOn: VERIFIED_ON,
  },
  {
    id: "M-FLATFILE",
    title: "Flat file (CSV) enrolment and un-enrolment",
    versions: "Moodle 5.0 docs and enrol_flatfile source strings",
    keywords: ["flat file", "flatfile", "del", "unenrol", "unenroll", "bulk", "csv", "enrolment file"],
    facts: [
      "Menu: Site administration > Plugins > Enrolments > Flat file (CSV).",
      "Line format: operation, role, user idnumber, course idnumber [, starttime [, endtime]]",
      "operation is add or del. role is student, teacher or teacheredit.",
      "Use ID numbers (idnumber fields), not database ids. Times are seconds since epoch.",
      "Example lines:\nadd, student, 5, CF101\ndel, student, 8, CF101",
      "The plugin setting for the file needs a full path; the file is deleted after processing.",
      "What 'del' does depends on the 'Unenrolment action' setting: Unenrol user from course; Keep user enrolled; or Disable course enrolment and remove roles.",
    ],
    unverified: ["Whether 'del' removes enrolments that were created manually: confirm on staging."],
    url: `${DOCS}/Flat_file`,
    verifiedOn: VERIFIED_ON,
  },
  {
    id: "M-COHORT",
    title: "Cohort sync",
    versions: "Moodle 5.0 docs",
    keywords: ["cohort", "cohort sync", "cohort1"],
    facts: [
      "With cohort sync, users added to or removed from the cohort are automatically enrolled or unenrolled. This applies to enrolments created by the sync.",
      "The Upload users column cohort1 adds a user to a cohort. The page does not describe removing users with it.",
    ],
    unverified: ["Effect of cohort removal on a separate manual enrolment of the same user."],
    url: `${DOCS}/Cohort_sync`,
    verifiedOn: VERIFIED_ON,
  },
  {
    id: "M-GIFT",
    title: "GIFT question format",
    versions: "Moodle 5.0 docs",
    keywords: ["gift", "question bank", "quiz", "import", "questions", "true false", "short answer"],
    facts: [
      "Plain UTF-8 text. At least one blank line must be left between questions.",
      "Multiple choice: = marks the correct answer, ~ marks wrong answers. Example: Who's buried in Grant's tomb?{=Grant ~no one ~Napoleon ~Churchill}",
      "True/false answers: {T}, {F}, {TRUE} or {FALSE}.",
      "Short answer: {=Grant =Ulysses S. Grant}",
      "An optional title is written as ::Title:: before the question.",
    ],
    url: `${DOCS}/GIFT_format`,
    verifiedOn: VERIFIED_ON,
  },
  {
    id: "M-AIKEN",
    title: "Aiken question format",
    versions: "Moodle 5.0 docs",
    keywords: ["aiken", "multiple choice", "question bank", "quiz", "mcq", "notepad"],
    facts: [
      "The question must be on one line. Each option starts with a capital letter followed by '.' or ')' and a space.",
      "The answer line follows the options immediately, for example: ANSWER: B",
      "Save as UTF-8 text. Letters and the word ANSWER must be capitalised.",
    ],
    url: `${DOCS}/Aiken_format`,
    verifiedOn: VERIFIED_ON,
  },
  {
    id: "M-LEARNING-PLANS",
    title: "Learning plans and templates",
    versions: "Moodle docs",
    keywords: ["learning plan", "learning plans", "competency", "competencies", "template", "regulatory path"],
    facts: [
      "Menu: Site administration > Competencies > Learning plan templates > Add new learning plan template.",
      "A template's Edit menu offers: Edit, Duplicate, Create learning plans, Add cohorts to sync, Delete.",
      "'Add cohorts to sync' creates plans for a cohort. 50 plans are created immediately; larger cohorts are processed by a scheduled task.",
      "Removing a cohort does not remove the plans already created.",
    ],
    url: `${DOCS}/Learning_plans`,
    verifiedOn: VERIFIED_ON,
  },
  {
    id: "M-CRON",
    title: "Cron",
    versions: "Moodle 5.0 docs",
    keywords: ["cron", "scheduled task", "scheduled tasks", "notification", "notifications", "email"],
    facts: [
      "Run cron every minute. Example: * * * * * /usr/bin/php /path/to/moodle/admin/cli/cron.php >/dev/null",
      "Web cron is deprecated. On Windows use Task Scheduler.",
      "Menu: Site administration > Server > Scheduled tasks.",
    ],
    url: `${DOCS}/Cron`,
    verifiedOn: VERIFIED_ON,
  },
  {
    id: "M-REQUIREMENTS-50",
    title: "Moodle 5.0 server requirements",
    versions: "Moodle 5.0",
    keywords: ["install", "installation", "setup", "requirements", "server", "php", "database", "upgrade"],
    facts: [
      "Upgrading to 5.0 requires Moodle 4.2.3 or later.",
      "PHP 8.2.0 minimum (8.3 and 8.4 supported), 64-bit only, sodium extension, max_input_vars of at least 5000.",
      "Minimum databases: PostgreSQL 14, MySQL 8.4, MariaDB 10.11.0, Aurora MySQL 8.0, SQL Server 2017. Oracle is not supported.",
      "The release page states that Moodle 5.0 no longer receives security fixes. Check the current supported release before a new installation.",
    ],
    url: "https://moodledev.io/general/releases/5.0",
    verifiedOn: VERIFIED_ON,
  },
  {
    id: "M-SCORM",
    title: "SCORM packages",
    versions: "Moodle 5.0 docs",
    keywords: ["scorm", "package", "module", "download"],
    facts: ["To add a SCORM activity: turn editing on, choose 'SCORM Package' in the activity chooser, and upload the file in the Package section."],
    unverified: ["The SCORM activity page does not describe downloading the original package from a course."],
    url: `${DOCS}/SCORM_activity`,
    verifiedOn: VERIFIED_ON,
  },
];

export function referenceText(entry: ReferenceEntry) {
  return [
    `${entry.title} (${entry.versions}; source ${entry.url})`,
    ...entry.facts.map((fact) => `- ${fact}`),
    ...(entry.unverified ?? []).map((item) => `- NOT VERIFIED: ${item}`),
  ].join("\n");
}
