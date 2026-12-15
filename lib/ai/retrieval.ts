/** Local, token-free relevance ranking shared by the assistant, investigations and duplicate detection. */

const STOPWORDS = new Set(
  (
    // English
    "a an and are as at be been but by can could did do does for from get give had has have how i if in into is it its me my no not of on or our please should so than that the their them then there these this those to us was we were what when where which who why will with would you your also just any some more other about guide tell show need want help issue problem " +
    // Roman Urdu / Hindi filler
    "aap aapko ab abhi acha agar agr aik aur bhi bhai btao btado batao bata chahiye hai hain h ha hu hon ho hoga hogi hota hoti hua huwa ka ke ki ko k kia kya kyunki kyun koi kese kaise kaisay krdo krdon krna krne krni kro kar karna karne karo kari kri kra kare karein krein keliye liye lekin m ma main mein mjhe mujhe mera meri nhi nahi na ne p par per phir pr se sath saath sirf sab tab to toh tum tumne wala wali ye yeh yaar yar wo woh jis jishe jise jo jata jati jaega tariqa tariqah tareeqa tarika raha rha rahi rhi btarhe btaya dena do hun hoon wajah theek thek"
  ).split(" "),
);

const SYNONYMS: Record<string, string> = {
  unenroll: "unenrol", unenrolled: "unenrol", unenrolment: "unenrol", unenrollment: "unenrol", unenroling: "unenrol", unenrolling: "unenrol",
  enroll: "enrol", enrolled: "enrol", enrolment: "enrol", enrollment: "enrol", enrolments: "enrol", enrollments: "enrol", enrolling: "enrol",
  suspension: "suspend", suspended: "suspend", suspending: "suspend",
  users: "user", courses: "course", tickets: "ticket", questions: "question", columns: "column", files: "file", plans: "plan",
  emails: "email", notifications: "notification", employees: "employee",
};

export function tokenize(text: string): string[] {
  const normalized = text
    .toLowerCase()
    .replace(/\bun[\s-]+(?=enrol)/g, "un")
    .replace(/\bflat[\s-]+file\b/g, "flatfile");
  const words = normalized.match(/[a-z0-9][a-z0-9_]*/g) ?? [];
  return words.map((word) => SYNONYMS[word] ?? word).filter((word) => word.length > 1 && !STOPWORDS.has(word));
}

export function queryTerms(text: string, limit = 40): string[] {
  return Array.from(new Set(tokenize(text))).slice(0, limit);
}

/** Whole-word score: a title hit counts three times as much as a body hit. */
export function scoreDocument(terms: string[], title: string, body: string): number {
  if (!terms.length) return 0;
  const titleWords = new Set(tokenize(title));
  const bodyWords = new Set(tokenize(body));
  return terms.reduce((score, term) => score + (titleWords.has(term) ? 3 : bodyWords.has(term) ? 1 : 0), 0);
}

export function rank<T>(
  items: T[],
  terms: string[],
  read: (item: T) => { title: string; body: string; boost?: number },
  options: { limit: number; minScore?: number },
): { item: T; score: number }[] {
  return items
    .map((item) => {
      const { title, body, boost = 0 } = read(item);
      return { item, score: scoreDocument(terms, title, body) + boost };
    })
    .filter(({ score }) => score >= (options.minScore ?? 2))
    .sort((a, b) => b.score - a.score)
    .slice(0, options.limit);
}

export function limitText(value: string, maxLength: number) {
  const trimmed = value.trim();
  if (trimmed.length <= maxLength) return trimmed;
  const prefix = trimmed.slice(0, maxLength);
  const boundary = Math.max(prefix.lastIndexOf(" "), prefix.lastIndexOf("\n"));
  return `${prefix.slice(0, boundary > maxLength * 0.8 ? boundary : maxLength).trimEnd()}…`;
}

/** Share of distinct words two texts have in common (0 to 1). */
export function similarity(a: string, b: string) {
  const left = new Set(tokenize(a));
  const right = new Set(tokenize(b));
  if (!left.size || !right.size) return 0;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared++;
  return shared / (left.size + right.size - shared);
}
