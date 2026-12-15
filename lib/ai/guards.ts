/** Deterministic checks for Moodle claims that are known to be false and have caused real harm. */

export type GuardViolation = { rule: string; correction: string };

const UNENROL = /un[\s-]?enrol/i;
const SUSPEND = /suspen[ds]/i;

function typeColumnWithValue(text: string, value: number) {
  const inline = new RegExp(`\\b(?:type\\d|type\\s*#|type\\s+column)[^.\\n]{0,90}?(?<![\\w.])[\`*'"]*${value}\\b(?!\\.\\d)`, "i");
  if (inline.test(text)) return true;
  // CSV block: a header naming a type column followed by a row ending in the value.
  const lines = text.split(/\r?\n/);
  return lines.some((line, index) => {
    const header = line.trim();
    if (!/^[a-z0-9_]+(?:\s*,\s*[a-z0-9_]+)+$/i.test(header)) return false;
    const columns = header.split(",").map((column) => column.trim().toLowerCase());
    const position = columns.findIndex((column) => /^type\d$/.test(column));
    if (position < 0) return false;
    return lines.slice(index + 1, index + 8).some((row) => row.split(",")[position]?.trim() === String(value));
  });
}

export function findViolations(text: string): GuardViolation[] {
  // A correct explanation of the type column names the teacher role that the value assigns.
  const namesNonEditingTeacher = /non[\s-]?editing\s+teacher/i.test(text);
  const namesTeacher = /teacher/i.test(text);
  const violations: GuardViolation[] = [];
  if (!namesNonEditingTeacher && typeColumnWithValue(text, 3) && UNENROL.test(text)) {
    violations.push({
      rule: "TYPE3_UNENROL",
      correction: "type1=3 does not un-enrol. type# sets the role: 1 = default course role, 2 = Teacher, 3 = Non-editing Teacher. Upload users cannot un-enrol a user from one course.",
    });
  }
  if (!namesTeacher && typeColumnWithValue(text, 2) && SUSPEND.test(text)) {
    violations.push({
      rule: "TYPE2_SUSPEND",
      correction: "type1=2 does not suspend. It assigns the Teacher role. Suspension is enrolstatus1=1.",
    });
  }
  return violations;
}

const DESTRUCTIVE = /\bun[\s-]?enrol|\bdeleted\s*[=,]?\s*1\b|\bdrop\s+(?:table|database)\b|\bpurge\b|\brm\s+-rf\b|^\s*del\s*,/im;

export function destructiveNotice(text: string): string | null {
  return DESTRUCTIVE.test(text)
    ? "This involves a destructive step. Back up first, test with one user on a staging site, and confirm the scope with the client."
    : null;
}
