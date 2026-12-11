import { readFileSync } from "node:fs";
import { bestContact, Contact, Relation } from "./contacts";
import { addDays, readCsvObjects, toCsv } from "./utils";

export const STAGES = ["lead", "watch", "preparing", "applied", "interviewing", "offer", "dormant", "closed"] as const;
export type Stage = (typeof STAGES)[number];

/** One application or lead. Dates are YYYY-MM-DD. Columns you leave empty are fine. */
export interface TrackerRow {
  id: string;
  company: string;
  role: string;
  stage: Stage;
  link?: string;
  /** Opportunity score, 0 to 100. Today's plan works on the highest first. */
  score?: number;
  your_call?: number;
  /** The day you asked for a referral, or started looking for someone to ask. */
  referral_asked_on?: string;
  /** Who referred you. One referrer per role. */
  referrer?: string;
  /** The email address the application, and any referral, used. */
  application_email?: string;
  applied_on?: string;
  hm_note_on?: string;
  last_follow_up_on?: string;
  follow_ups?: number;
  next?: string;
  next_date?: string;
  notes?: string;
}

export const TRACKER_COLUMNS = ["id", "company", "role", "stage", "link", "score", "your_call", "referral_asked_on", "referrer", "application_email", "applied_on", "hm_note_on", "last_follow_up_on", "follow_ups", "next", "next_date", "notes"];

export interface PipelineConfig {
  /** How long to look for a referral before applying anyway. */
  referral_hunt_days: number;
  /** Days after applying before the note to the hiring manager. */
  hm_note_after_days: number;
  follow_up_after_days: number;
  max_follow_ups: number;
  /** When more rows than this are overdue, sort the tracker out before planning new work. */
  reconcile_when_overdue_over: number;
  daily_caps: { applications: number; new_outreach: number; follow_ups: number };
  /** Who to ask first when you know several people at a company. */
  contact_priority: Relation[];
  /** People you may ask for a referral straight away. Anyone else gets a request for their view first. */
  referral_ok_relations: Relation[];
}

export type Bucket = "applications" | "new_outreach" | "follow_ups" | "other";

export interface Step {
  row: TrackerRow;
  bucket: Bucket;
  action: string;
  due: string;
  rule: string;
  contact?: Contact;
}

export interface DayPlan {
  today: string;
  reconcile: boolean;
  overdue: TrackerRow[];
  planned: Step[];
  held: Array<{ step: Step; why: string }>;
  upcoming: Step[];
}

export function loadPipelineConfig(path?: string): PipelineConfig {
  const file = path ?? new URL("../config/pipeline.json", import.meta.url);
  return JSON.parse(readFileSync(file, "utf8")) as PipelineConfig;
}

const number = (value: string | undefined) => (value === undefined || value === "" ? undefined : Number(value));
const text = (value: string | undefined) => (value ? value : undefined);

export function parseTracker(csv: string): TrackerRow[] {
  const problems: string[] = [];
  const rows = readCsvObjects(csv).map((raw, index) => {
    const stage = (raw.stage ?? "").toLowerCase() as Stage;
    if (!raw.id || !raw.company) problems.push(`row ${index + 1}: id and company are required`);
    if (!(STAGES as readonly string[]).includes(stage)) problems.push(`row ${index + 1} (${raw.id}): stage must be one of ${STAGES.join(", ")}`);
    return {
      id: raw.id,
      company: raw.company,
      role: raw.role ?? "",
      stage,
      link: text(raw.link),
      score: number(raw.score),
      your_call: number(raw.your_call),
      referral_asked_on: text(raw.referral_asked_on),
      referrer: text(raw.referrer),
      application_email: text(raw.application_email),
      applied_on: text(raw.applied_on),
      hm_note_on: text(raw.hm_note_on),
      last_follow_up_on: text(raw.last_follow_up_on),
      follow_ups: number(raw.follow_ups),
      next: text(raw.next),
      next_date: text(raw.next_date),
      notes: text(raw.notes)
    } satisfies TrackerRow;
  });
  if (problems.length) throw new Error(`Invalid tracker:\n- ${problems.join("\n- ")}`);
  return rows;
}

export function loadTracker(path: string) {
  return parseTracker(readFileSync(path, "utf8"));
}

function latest(...dates: Array<string | undefined>) {
  return dates.filter((date): date is string => Boolean(date)).sort().at(-1);
}

function weights(config: PipelineConfig): Partial<Record<Relation, number>> {
  const count = config.contact_priority.length;
  return Object.fromEntries(config.contact_priority.map((relation, index) => [relation, count - index]));
}

const relationText = (contact: Contact) => contact.relation.replaceAll("_", " ");

/** The next step for one row, following the playbook. Returns undefined for dormant and closed rows. */
export function nextStep(row: TrackerRow, contacts: Contact[], config: PipelineConfig, today: string): Step | undefined {
  const hunt = config.referral_hunt_days;
  const huntText = `${hunt * 24} hours`;
  const contact = bestContact(row.company, contacts, weights(config));
  const step = (bucket: Bucket, action: string, due: string, rule: string, who?: Contact): Step => ({ row, bucket, action, due, rule, contact: who });

  let proposed: Step | undefined;
  if (row.stage === "dormant" || row.stage === "closed") return undefined;
  if (row.stage === "offer") {
    proposed = step("other", "Check the offer against your walk-away and target, and get the band and the full offer in writing before you answer.", today, "offer");
  } else if (row.stage === "interviewing") {
    proposed = step("other", "Prepare for the next round from the posting's own words; send a short thank-you within a day of each round.", row.next_date ?? today, "interviewing");
  } else if (row.stage === "watch") {
    proposed = contact
      ? step("new_outreach", `Ask ${contact.name} (${relationText(contact)}) how the team hires. Ask for views, not for a job.`, today, "watch: warm contact", contact)
      : step("other", "Map the team's leaders and find one warm contact (alumni, former colleagues). Add them to your contacts before writing to anyone.", today, "watch: no contact yet");
  } else if (row.applied_on || row.stage === "applied") {
    const applied = row.applied_on ?? today;
    const followUps = row.follow_ups ?? 0;
    const last = latest(applied, row.hm_note_on, row.last_follow_up_on) ?? applied;
    if (!row.hm_note_on) {
      proposed = step("new_outreach", "Short note to the hiring manager or the person who posted the role: one line on fit, one thing your application doesn't say. No CV in the first message.", addDays(applied, config.hm_note_after_days), "after applying: hiring manager note");
    } else if (followUps < config.max_follow_ups) {
      proposed = step("follow_ups", "Follow up with something new: an update, an insight or a sharper question. Not a status check.", addDays(last, config.follow_up_after_days), `follow-up ${followUps + 1} of ${config.max_follow_ups}`);
    } else {
      proposed = step("other", `No reply after ${config.max_follow_ups} follow-ups: move this to dormant, or try one new person at ${row.company}.`, addDays(last, config.follow_up_after_days), "follow-ups used");
    }
  } else if (row.referrer) {
    const email = row.application_email ? ` with ${row.application_email}, the email the referral used` : ", with the same email the referral used";
    proposed = step("applications", `Check the referral went in, then apply${email}. Don't ask anyone else for a referral on this role.`, row.referral_asked_on ? addDays(row.referral_asked_on, hunt) : today, "one referrer per role");
  } else if (row.referral_asked_on) {
    proposed = step("applications", `Apply. If a referral came through, apply with the email it used; if not, apply directly and tell your contact.`, addDays(row.referral_asked_on, hunt), `${huntText} passed`);
  } else if (contact && config.referral_ok_relations.includes(contact.relation)) {
    proposed = step("new_outreach", `Ask ${contact.name} (${relationText(contact)}) for a referral or an introduction, with a two-line note they can forward. Apply after ${huntText} either way.`, today, `${hunt * 24}-hour referral hunt`, contact);
  } else if (contact) {
    proposed = step("new_outreach", `Ask ${contact.name} (${relationText(contact)}) for a view of the team, not a referral; a referral comes after a good conversation, or when offered. Apply after ${huntText} either way.`, today, `${hunt * 24}-hour referral hunt: views first`, contact);
  } else {
    proposed = step("other", `Look for one warm contact (alumni, former colleagues, the team) for up to ${huntText}. Put today's date in referral_asked_on, then apply when the time is up, contact or not.`, today, `${hunt * 24}-hour referral hunt: no contact on file`);
  }
  // Your own later date wins: if you pushed a row out on purpose, the plan respects it.
  if (row.next_date && row.next_date > today && row.next_date > proposed.due) proposed = { ...proposed, due: row.next_date };
  return proposed;
}

/** Today's work within the daily caps, highest score first, with at most one new message per company a day. */
export function planDay(rows: TrackerRow[], contacts: Contact[], config: PipelineConfig, today: string): DayPlan {
  const active = rows.filter((row) => row.stage !== "dormant" && row.stage !== "closed");
  const overdue = active.filter((row) => row.next_date && row.next_date < today);
  const steps = active.map((row) => nextStep(row, contacts, config, today)).filter((step): step is Step => Boolean(step));
  const due = steps.filter((step) => step.due <= today).sort((a, b) => (b.row.score ?? 0) - (a.row.score ?? 0) || a.due.localeCompare(b.due));
  const upcoming = steps.filter((step) => step.due > today).sort((a, b) => a.due.localeCompare(b.due));
  const used = { applications: 0, new_outreach: 0, follow_ups: 0 };
  const contactedToday = new Set<string>();
  const planned: Step[] = [];
  const held: Array<{ step: Step; why: string }> = [];
  for (const step of due) {
    if (step.bucket === "other") {
      planned.push(step);
      continue;
    }
    const company = step.row.company.toLowerCase();
    if (step.bucket === "new_outreach" && contactedToday.has(company)) {
      held.push({ step, why: `one new message per company a day; ${step.row.company} already has one` });
      continue;
    }
    if (used[step.bucket] >= config.daily_caps[step.bucket]) {
      held.push({ step, why: `daily cap for ${step.bucket.replace("_", " ")} reached (${config.daily_caps[step.bucket]})` });
      continue;
    }
    used[step.bucket] += 1;
    if (step.bucket === "new_outreach") contactedToday.add(company);
    planned.push(step);
  }
  return { today, reconcile: overdue.length > config.reconcile_when_overdue_over, overdue, planned, held, upcoming };
}

/** The tracker with each row's next step and date filled in from the plan. Your other columns are kept as they are. */
export function trackerWithNextSteps(rows: TrackerRow[], contacts: Contact[], config: PipelineConfig, today: string) {
  const out = rows.map((row) => {
    const step = nextStep(row, contacts, config, today);
    const values: Record<string, string> = {};
    for (const column of TRACKER_COLUMNS) {
      const value = row[column as keyof TrackerRow];
      values[column] = value === undefined ? "" : String(value);
    }
    if (step) {
      values.next = step.action;
      values.next_date = step.due;
    }
    return values;
  });
  return toCsv(out, TRACKER_COLUMNS);
}
