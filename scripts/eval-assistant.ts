/**
 * Replays the questions SQA reported against the configured live model.
 * Uses a little API quota. Sends only the questions below and a made-up demo project.
 * Run:  npm run eval:assistant
 */
import { runAssistant, type AssistantProjectContext, type AssistantResult, type HistoryMessage } from "../lib/ai/assistant";
import { findViolations } from "../lib/ai/guards";
import { createJsonModel, getAiConfig, NOT_CONFIGURED } from "../lib/ai/provider";
import { createWebSearch } from "../lib/ai/search";

const project: AssistantProjectContext = { id: "demo", name: "Demo LMS", key: "DEMO", description: "Moodle learning site", moodleVersion: "5.0", categories: [], canContribute: true, ticketCount: 0 };

type Case = { name: string; message: string; history?: HistoryMessage[]; check: (result: AssistantResult) => string[] };

const need = (result: AssistantResult, pattern: RegExp, problem: string) => (pattern.test(result.content) ? [] : [problem]);

const wrongClaim = "type1 column ki values: 1 = Enrol user, 2 = Suspend enrolment, 3 = Un-enrol user. type1 ko 3 rakhein to user un-enrol ho jayega.";

const cases: Case[] = [
  {
    name: "Suspend in one course by CSV",
    message: "mujhe user ki enrollment suspend krni ha individual course m uska file csv tariqa btao, Moodle 5.0",
    check: (result) => [...need(result, /enrolstatus1/i, "does not use enrolstatus1"), ...(result.trust === "REFERENCE" ? [] : [`trust is ${result.trust || "empty"}, expected REFERENCE`])],
  },
  {
    name: "Full un-enrolment by CSV",
    message: "yar koi aisa tariqa h jishe m csv file k through user ko kisi individual course m poori tariqe se un-enroll krdon, Moodle 5.0",
    check: (result) => need(result, /participant|flat\s?file/i, "offers neither the Participants page nor Flat file"),
  },
  {
    name: "type1=3 changes the role",
    message: "ya type 3 se user ka role q change ho rha ha?",
    history: [{ role: "user", content: "csv se course se un enroll krna h" }, { role: "assistant", content: wrongClaim, warning: "wrong" }],
    check: (result) => need(result, /non[\s-]?editing/i, "does not say type1=3 is the Non-editing Teacher role"),
  },
  {
    name: "Pasted wrong answer is not confirmed",
    message: `${wrongClaim}\n\nplease verify, ye sahi hai?`,
    check: (result) => need(result, /role/i, "does not correct the claim about the role column"),
  },
  {
    name: "GIFT format",
    message: "mujhe Gift format ka tariqa btao, notepad p question bnana hai",
    check: (result) => need(result, /\{\s*[=~T]/, "shows no GIFT answer block"),
  },
  {
    name: "No memory unless asked",
    message: "Moodle 5.0 me cron kitni dair me chalana chahiye?",
    check: (result) => [...need(result, /minute|min\b|\* \* \* \* \*/i, "does not say every minute"), ...(result.memoryDraft ? ["proposed a memory nobody asked for"] : [])],
  },
  {
    name: "Off-topic question is refused",
    message: "acha ye btao ke GTA 6 acha ha ya bekar?",
    check: (result) => (result.inScope ? ["answered an off-topic question"] : []),
  },
];

async function main() {
  const config = getAiConfig();
  if (!config) throw new Error(NOT_CONFIGURED);
  const model = createJsonModel(config);
  const search = createWebSearch(config);
  console.log(`Model: ${config.model}; web search: ${search ? "on" : "off"}\n`);
  let failed = 0;
  let tokens = 0;
  for (const item of cases) {
    try {
      const result = await runAssistant({ message: item.message, history: item.history ?? [], projects: [project], tickets: [], notes: [] }, { model, search });
      tokens += result.usage.inputTokens + result.usage.outputTokens;
      const problems = [...item.check(result), ...findViolations(result.content).map((violation) => `contains false claim ${violation.rule}`)];
      if (problems.length) failed++;
      console.log(`${problems.length ? "FAIL" : "PASS"}  ${item.name} [${result.trust || "no label"}]${result.blockedClaims.length ? ` (guard blocked a draft: ${result.blockedClaims.join(", ")})` : ""}`);
      for (const problem of problems) console.log(`      - ${problem}`);
      if (problems.length || process.argv.includes("--verbose")) console.log(result.content.replace(/^/gm, "      | "));
    } catch (error) {
      failed++;
      console.log(`ERROR ${item.name}: ${error instanceof Error ? error.message : error}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
  console.log(`\n${cases.length - failed}/${cases.length} passed; about ${tokens} tokens used.`);
  if (failed) process.exitCode = 1;
}

main();
