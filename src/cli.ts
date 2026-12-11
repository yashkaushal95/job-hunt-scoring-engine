import { readFileSync, writeFileSync } from "node:fs";
import { AssessOptions, assessJob } from "./assess";
import { getFetcher, BoardProvider } from "./connectors";
import { bestContact, Contact, contactsAt, firstName, loadContacts } from "./contacts";
import { evaluate, EvalReport, LABELS, parseLabels } from "./evaluate";
import { loadOpportunityConfig } from "./opportunity";
import { checkMessage, draftMessage, loadOutreachConfig } from "./outreach";
import { loadPipelineConfig, loadTracker, planDay, Step, trackerWithNextSteps } from "./pipeline";
import { loadProfile } from "./profile";
import { ACTION_ORDER, buildQueue, scoreAll } from "./queue";
import { RubricConfig, scoreRecord } from "./rubric";
import { scoreWatchList, WatchRubric } from "./watch";
import { JobSearchProfile, NormalizedJob, Source } from "./types";
import { isoDate } from "./utils";

type Args = { command: string; flags: Record<string, string | true>; sets: string[] };

function parseArgs(argv: string[]): Args {
  const [command = "help", ...rest] = argv;
  const flags: Record<string, string | true> = {};
  const sets: string[] = [];
  for (let i = 0; i < rest.length; i += 1) {
    const token = rest[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = rest[i + 1];
    if (next === undefined || next.startsWith("--")) flags[key] = true;
    else {
      if (key === "set") sets.push(next);
      else flags[key] = next;
      i += 1;
    }
  }
  return { command, flags, sets };
}

function flag(args: Args, key: string, fallback?: string): string {
  const value = args.flags[key];
  if (typeof value === "string") return value;
  if (fallback !== undefined) return fallback;
  throw new Error(`Missing --${key}`);
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

interface JobsFile {
  as_of?: string;
  jobs: NormalizedJob[];
}

function loadJobs(args: Args) {
  const file = readJson<JobsFile>(flag(args, "jobs", "data/jobs.json"));
  const sources = readJson<Source[]>(flag(args, "sources", "data/sources.json"));
  const asOf = flag(args, "as-of", file.as_of ?? isoDate(new Date()));
  return { jobs: file.jobs, sources, asOf, now: new Date(`${asOf}T12:00:00Z`) };
}

function contactsFrom(args: Args, fallback = ""): Contact[] {
  const path = flag(args, "contacts", fallback);
  return path ? loadContacts(path) : [];
}

function assessOptions(args: Args, now: Date): AssessOptions {
  const calls = flag(args, "calls", "");
  return {
    now,
    contacts: contactsFrom(args),
    opportunity: flag(args, "rubric", "") ? loadOpportunityConfig(flag(args, "rubric")) : undefined,
    yourCalls: calls ? readJson<Record<string, number>>(calls) : undefined
  };
}

const pct = (value: number) => `${Math.round(value * 100)}%`;
const VARIANT_TAG = { home: "", global_employer: " · foreign employer", abroad: " · abroad" } as const;

function runQueue(args: Args) {
  const profile = loadProfile(flag(args, "profile"));
  const { jobs, sources, asOf, now } = loadJobs(args);
  const scored = scoreAll(jobs, sources, profile, assessOptions(args, now));
  if (args.flags.json) {
    console.log(JSON.stringify(scored.map(({ job, result, opportunity, pay, permit }) => ({ id: job.id, title: job.role_title, company: job.company_name, route: result.recommended_action, opportunity, pay, permit, fit: result })), null, 2));
    return;
  }
  const top = Number(flag(args, "top", "50"));
  const queue = buildQueue(scored);
  console.log(`${profile.name}: ${jobs.length} postings, as of ${asOf}`);
  console.log("Routes come from the fit rules. Within a route, postings are ranked by the opportunity score (0 to 100).\n");
  for (const action of ACTION_ORDER) {
    const items = queue[action];
    if (!items.length) continue;
    console.log(`${action.replace("_", " ").toUpperCase()} (${items.length})`);
    for (const { job, result, opportunity } of items.slice(0, top)) {
      console.log(`  ${String(opportunity.total).padStart(3)} ${(opportunity.gate ? "gated" : opportunity.band).padEnd(6)}  ${job.id}  ${job.role_title} | ${job.company_name} | ${job.location}${VARIANT_TAG[opportunity.variant]}`);
      const good = (result.main_positive_factors ?? []).slice(0, 2);
      if (opportunity.warm_contact) good.push(`warm path: ${opportunity.warm_contact.name} (${opportunity.warm_contact.relation.replaceAll("_", " ")})`);
      const bad = (result.main_risk_factors ?? []).filter((risk) => !risk.startsWith("route_")).slice(0, 3).join(", ");
      if (good.length) console.log(`               + ${good.join("; ")}`);
      if (bad) console.log(`               - ${bad}`);
    }
    console.log("");
  }
  const unset = scored.filter((item) => item.opportunity.flags.includes("your_call_not_set")).length;
  if (unset) console.log(`Your call is at the default for ${unset} postings. Give your own 0 to 10 in a calls file: --calls examples/calls.json`);
  if (!args.flags.contacts) console.log("No contacts file given, so no posting earns warm-path points. Add one: --contacts examples/contacts.json");
}

function runExplain(args: Args) {
  const profile = loadProfile(flag(args, "profile"));
  const { jobs, sources, now } = loadJobs(args);
  const id = flag(args, "job");
  const job = jobs.find((item) => item.id === id);
  if (!job) throw new Error(`No job with id ${id}`);
  const source = sources.find((item) => item.id === job.source_id);
  if (!source) throw new Error(`No source with id ${job.source_id}`);
  const assessment = assessJob(job, source, profile, assessOptions(args, now));
  if (args.flags.json) {
    console.log(JSON.stringify(assessment, null, 2));
    return;
  }
  const { result, opportunity, pay, permit } = assessment;
  console.log(`${job.id}  ${job.role_title} | ${job.company_name} | ${job.location}`);
  console.log(`Route: ${(result.recommended_action ?? "monitor").replace("_", " ")} (fit rules score ${result.total_score})`);
  console.log(`Opportunity: ${opportunity.total} of 100, ${opportunity.gate ? `gated (${opportunity.gate.replaceAll("_", " ")})` : opportunity.band} · ${opportunity.variant_label}`);
  for (const component of opportunity.components) {
    console.log(`  ${component.label.padEnd(24)} ${String(component.points).padStart(4)} of ${String(component.max).padEnd(3)} ${component.why}`);
  }
  console.log(`Pay: ${pay.note}`);
  if (permit.status !== "not_needed") console.log(`Permit${permit.rule ? ` (${permit.rule}, ${permit.route})` : ""}: ${permit.status.replaceAll("_", " ")}${permit.notes.length ? `\n  ${permit.notes.join("\n  ")}` : ""}`);
  const risks = result.risk_flags.filter((risk) => !risk.startsWith("route_") && risk !== "strong_signal");
  if (risks.length) console.log(`Risks: ${risks.join(", ")}`);
  console.log(`Why this route: ${result.why_ranked}`);
}

function printStep(step: Step, extra = "") {
  const score = step.row.score === undefined ? "" : ` · score ${step.row.score}`;
  console.log(`    ${step.row.id}  ${step.row.company}, ${step.row.role}${score}${extra}`);
  console.log(`         ${step.action}  [${step.rule}]`);
}

function runPipeline(args: Args) {
  const rows = loadTracker(flag(args, "tracker", "examples/tracker.csv"));
  const contacts = contactsFrom(args, "examples/contacts.json");
  const config = loadPipelineConfig(flag(args, "config", "") || undefined);
  const today = flag(args, "today", isoDate(new Date()));
  const plan = planDay(rows, contacts, config, today);
  const active = rows.filter((row) => row.stage !== "dormant" && row.stage !== "closed").length;
  console.log(`Pipeline for ${today}: ${active} active rows, ${plan.overdue.length} overdue by your own dates.\n`);
  if (plan.reconcile) {
    console.log(`RECONCILE FIRST: ${plan.overdue.length} rows are overdue, more than ${config.reconcile_when_overdue_over}. Confirm, re-date or close each one before starting new work.\n`);
  }
  console.log("TODAY");
  const buckets = [
    ["applications", "Applications", config.daily_caps.applications],
    ["new_outreach", "New outreach", config.daily_caps.new_outreach],
    ["follow_ups", "Follow-ups", config.daily_caps.follow_ups],
    ["other", "Other", undefined]
  ] as const;
  for (const [bucket, label, cap] of buckets) {
    const steps = plan.planned.filter((step) => step.bucket === bucket);
    console.log(`  ${label} (${steps.length}${cap === undefined ? "" : ` of ${cap}`})`);
    steps.forEach((step) => printStep(step));
  }
  if (plan.held.length) {
    console.log("\nHELD FOR ANOTHER DAY");
    plan.held.forEach(({ step, why }) => printStep(step, ` · ${why}`));
  }
  if (plan.upcoming.length) {
    console.log("\nCOMING UP");
    plan.upcoming.slice(0, 10).forEach((step) => console.log(`    ${step.due}  ${step.row.id}  ${step.row.company}: ${step.action}`));
  }
  if (plan.overdue.length) console.log(`\nOverdue by your own dates: ${plan.overdue.map((row) => `${row.id} (${row.next_date})`).join(", ")}`);
  console.log("\nNothing is sent for you: every message goes out from your own account, after you read it.");
  const out = flag(args, "out", "");
  if (out) {
    writeFileSync(out, trackerWithNextSteps(rows, contacts, config, today));
    console.log(`Tracker with next steps written to ${out}. Your own file is unchanged.`);
  }
}

function runOutreach(args: Args) {
  const config = loadOutreachConfig(flag(args, "config", "") || undefined);
  if (args.flags.list) {
    for (const [id, template] of Object.entries(config.templates)) console.log(`${id.padEnd(20)} ${template.label} (${config.channels[template.channel]?.label ?? template.channel})`);
    return;
  }
  const profile: JobSearchProfile = loadProfile(flag(args, "profile", "profiles/delhi-strategy.json"));
  const rows = loadTracker(flag(args, "tracker", "examples/tracker.csv"));
  const contacts = contactsFrom(args, "examples/contacts.json");
  const pipeline = loadPipelineConfig();
  const rowId = flag(args, "row");
  const row = rows.find((item) => item.id === rowId);
  if (!row) throw new Error(`No tracker row with id ${rowId}`);
  const named = flag(args, "contact", "");
  const contact = named ? contactsAt(row.company, contacts).find((item) => item.name.toLowerCase() === named.toLowerCase()) : bestContact(row.company, contacts, Object.fromEntries(pipeline.contact_priority.map((relation, index) => [relation, pipeline.contact_priority.length - index])));
  const values: Record<string, string | undefined> = {
    first_name: contact ? firstName(contact) : undefined,
    to_name: contact && (contact.relation === "poster" || contact.relation === "hiring_team") ? firstName(contact) : undefined,
    shared_context: contact?.context,
    company: row.company,
    role: row.role,
    link: row.link,
    applied_on: row.applied_on,
    blurb: profile.outreach?.blurb,
    proof_point: profile.outreach?.proof_point,
    my_first_name: profile.outreach?.first_name
  };
  for (const pair of args.sets) {
    const at = pair.indexOf("=");
    if (at > 0) values[pair.slice(0, at).trim()] = pair.slice(at + 1);
  }
  const draft = draftMessage(flag(args, "template"), values, config);
  const channel = config.channels[draft.channel];
  console.log(`Template: ${draft.template} · ${channel?.label ?? draft.channel}`);
  console.log(`To: ${contact ? `${contact.name} (${contact.relation.replaceAll("_", " ")}) at ${row.company}` : `nobody on your contacts list at ${row.company}`}\n`);
  console.log(draft.text);
  console.log(`\n${draft.text.length} characters, ${draft.text.trim().split(/\s+/).length} words.`);
  if (!draft.issues.length) console.log("Checks: no problems found.");
  draft.issues.forEach((issue) => console.log(`${issue.level === "error" ? "ERROR" : "Warning"}: ${issue.message}`));
  console.log("Read it once more and send it yourself.");
  if (draft.issues.some((issue) => issue.level === "error")) process.exitCode = 1;
}

function runCheck(args: Args) {
  const config = loadOutreachConfig(flag(args, "config", "") || undefined);
  const text = flag(args, "text");
  const issues = checkMessage(text, flag(args, "channel"), config, { firstNote: Boolean(args.flags["first-note"]) });
  console.log(`${text.length} characters, ${text.trim().split(/\s+/).length} words.`);
  if (!issues.length) console.log("No problems found.");
  issues.forEach((issue) => console.log(`${issue.level === "error" ? "ERROR" : "Warning"}: ${issue.message}`));
  if (issues.some((issue) => issue.level === "error")) process.exitCode = 1;
}

interface CompaniesFile {
  as_of?: string;
  companies: Array<Record<string, unknown>>;
}

function runWatch(args: Args) {
  const rubric = readJson<WatchRubric>(flag(args, "rubric", "config/company-watch.json"));
  const profile = loadProfile(flag(args, "profile", "profiles/delhi-strategy.json"));
  const file = readJson<CompaniesFile>(flag(args, "companies", "data/companies.json"));
  const contacts = contactsFrom(args, "examples/contacts.json");
  const asOf = flag(args, "as-of", file.as_of ?? isoDate(new Date()));
  const now = new Date(`${asOf}T12:00:00Z`);
  const results = scoreWatchList(file.companies, rubric, profile, contacts, loadPipelineConfig().contact_priority, now);
  console.log(`${rubric.name}: ${results.length} companies, as of ${asOf}\n`);
  const titles = { advance: "WATCH LIST", review: "MAYBE", pass: "SKIP" } as const;
  for (const action of ["advance", "review", "pass"] as const) {
    const items = results.filter((item) => item.result.action === action);
    if (!items.length) continue;
    console.log(`${titles[action]} (${items.length})`);
    for (const { result, contact } of items) {
      console.log(`  ${String(result.total).padStart(3)}  ${result.name}`);
      result.reasons.slice(0, 3).forEach((reason) => console.log(`         ${reason}`));
      if (action === "advance") console.log(`         next: ${contact ? `ask ${contact.name} how the team hires (views, not a job)` : "find a founder or one warm contact, then send one note asking how the team hires"}`);
    }
    console.log("");
  }
}

interface DealsFile {
  as_of?: string;
  deals: Array<Record<string, unknown>>;
}

function runDeals(args: Args) {
  const rubric = readJson<RubricConfig>(flag(args, "rubric"));
  const file = readJson<DealsFile>(flag(args, "deals"));
  const results = file.deals.map((deal) => scoreRecord(deal, rubric));
  const order = { advance: 0, review: 1, pass: 2 } as const;
  results.sort((a, b) => order[a.action] - order[b.action] || b.total - a.total);
  if (args.flags.json) {
    console.log(JSON.stringify(results, null, 2));
    return;
  }
  console.log(`${rubric.name}: ${results.length} companies\n`);
  for (const action of ["advance", "review", "pass"] as const) {
    const items = results.filter((result) => result.action === action);
    if (!items.length) continue;
    console.log(`${action.toUpperCase()} (${items.length})`);
    for (const result of items) {
      console.log(`  ${String(result.total).padStart(3)}  ${result.name}`);
      result.reasons.slice(0, 3).forEach((reason) => console.log(`         ${reason}`));
    }
    console.log("");
  }
}

function reportMarkdown(report: EvalReport, profileName: string, asOf: string) {
  const lines: string[] = [];
  lines.push(`# Evaluation: ${profileName}`, "");
  lines.push(`Labelled postings: ${report.labelled} (as of ${asOf}). One reviewer labelled each posting apply, review, monitor or ignore without seeing the engine's output.`, "");
  lines.push("| Measure | Result |", "| --- | --- |");
  lines.push(`| Exact agreement (4 labels) | ${pct(report.exact_agreement)} |`);
  lines.push(`| Shortlist agreement (apply or review, against monitor or ignore) | ${pct(report.shortlist_agreement)} |`);
  lines.push(`| Cohen's kappa (4 labels) | ${report.kappa.toFixed(2)} |`);
  lines.push(`| Time per scoring pass (${report.timing.jobs} postings, mean of ${report.timing.runs} runs) | ${report.timing.ms_per_run.toFixed(2)} ms |`);
  lines.push(`| Time per 1,000 postings | ${report.timing.ms_per_1000_jobs.toFixed(1)} ms |`, "");
  lines.push("No network or model calls are made while scoring, so a run costs local compute only.", "");
  lines.push("## Opportunity score by the reviewer's label", "", "The routes are what the agreement figures test. The opportunity score ranks postings within a route; it should fall from apply to ignore.", "");
  lines.push("| Reviewer's label | Postings | Mean opportunity score |", "| --- | --- | --- |");
  for (const label of LABELS) {
    const row = report.priority_by_label[label];
    lines.push(`| ${label} | ${row.count} | ${row.count ? row.mean.toFixed(1) : "-"} |`);
  }
  lines.push("", "## Confusion matrix", "", `| Reviewer \\ Engine | ${LABELS.join(" | ")} |`, `| --- | ${LABELS.map(() => "---").join(" | ")} |`);
  for (const human of LABELS) lines.push(`| ${human} | ${LABELS.map((engine) => report.confusion[human][engine]).join(" | ")} |`);
  lines.push("", "## Disagreements", "");
  if (!report.disagreements.length) lines.push("None.");
  else {
    lines.push("| Posting | Reviewer | Engine | Score | Engine's main reasons and risks | Reviewer's note |", "| --- | --- | --- | --- | --- | --- |");
    for (const d of report.disagreements) {
      const why = `${d.why.replace(/\|/g, "/")}${d.risks.length ? `. Risks: ${d.risks.join(", ")}` : ""}`;
      lines.push(`| ${d.job_id}: ${d.title}, ${d.company} | ${d.human} | ${d.engine} | ${d.score} | ${why} | ${d.note.replace(/\|/g, "/")} |`);
    }
  }
  return `${lines.join("\n")}\n`;
}

function runEval(args: Args) {
  const profile = loadProfile(flag(args, "profile"));
  const { jobs, sources, asOf, now } = loadJobs(args);
  const labels = parseLabels(readFileSync(flag(args, "labels"), "utf8"));
  if (!labels.length) {
    console.log("No labels yet. Fill the label column of the labels file (apply, review, monitor or ignore), then run this again.");
    return;
  }
  const report = evaluate(jobs, sources, profile, labels, { now }, Number(flag(args, "runs", "200")));
  const markdown = reportMarkdown(report, profile.name, asOf);
  const out = flag(args, "out", "eval/results.md");
  writeFileSync(out, markdown);
  console.log(markdown);
  console.log(`Written to ${out}`);
}

async function runFetch(args: Args) {
  const provider = flag(args, "provider") as BoardProvider;
  const board = flag(args, "board", "");
  const name = flag(args, "name", board || "Unknown company");
  const source = { id: board || name, name, ats_type: provider, ats_identifier: board || undefined, job_feed_url: flag(args, "feed-url", ""), url: flag(args, "url", "") };
  const jobs = await getFetcher(source).fetchJobs(source);
  const out = flag(args, "out", "");
  const payload = JSON.stringify({ as_of: isoDate(new Date()), jobs: jobs.map((job, index) => ({ id: `${source.id}-${index + 1}`, ...job })) }, null, 2);
  if (out) {
    writeFileSync(out, payload);
    console.log(`${jobs.length} postings written to ${out}. Add a matching entry to your sources file before scoring them.`);
  } else console.log(payload);
}

const HELP = `Usage:
  queue     --profile <file> [--jobs data/jobs.json] [--sources data/sources.json] [--contacts <file>] [--calls <file>] [--rubric config/opportunity.json] [--as-of YYYY-MM-DD] [--top N] [--json]
  explain   --profile <file> --job <id> [same options as queue] [--json]
  pipeline  [--tracker examples/tracker.csv] [--contacts examples/contacts.json] [--today YYYY-MM-DD] [--config config/pipeline.json] [--out <file>]
  outreach  --template <id> --row <tracker id> [--contact <name>] [--set key=value ...] [--tracker <file>] [--contacts <file>] [--profile <file>]
  outreach  --list
  check     --channel linkedin_note|linkedin_message|email|chat --text "<message>" [--first-note]
  watch     [--profile <file>] [--companies data/companies.json] [--rubric config/company-watch.json] [--contacts <file>] [--as-of YYYY-MM-DD]
  eval      --profile <file> --labels <file> [--runs 200] [--out eval/results.md]
  deals     --rubric <file> --deals <file> [--json]
  fetch     --provider greenhouse|lever|ashby|teamtailor|personio --board <slug> [--name <company>] [--feed-url <url>] [--out <file>]`;

// Piping into a command that stops reading early, such as head, should end quietly.
process.stdout.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code === "EPIPE") process.exit(0);
  throw error;
});

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.command === "queue") runQueue(args);
  else if (args.command === "explain") runExplain(args);
  else if (args.command === "pipeline") runPipeline(args);
  else if (args.command === "outreach") runOutreach(args);
  else if (args.command === "check") runCheck(args);
  else if (args.command === "watch") runWatch(args);
  else if (args.command === "eval") runEval(args);
  else if (args.command === "deals") runDeals(args);
  else if (args.command === "fetch") await runFetch(args);
  else console.log(HELP);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
