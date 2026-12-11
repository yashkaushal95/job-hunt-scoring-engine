import { test } from "node:test";
import assert from "node:assert/strict";
import { Contact, loadContacts } from "../src/contacts";
import { loadPipelineConfig, loadTracker, nextStep, parseTracker, planDay, TrackerRow } from "../src/pipeline";

const config = loadPipelineConfig();
const contacts = loadContacts("examples/contacts.json");
const rows = loadTracker("examples/tracker.csv");
const today = "2026-12-11";
const row = (id: string) => rows.find((item) => item.id === id)!;
const lead = (extra: Partial<TrackerRow>): TrackerRow => ({ id: "x", company: "Nowhere Ltd", role: "Strategy Manager", stage: "lead", ...extra });

test("a lead with a former colleague at the company starts with a referral ask today", () => {
  const step = nextStep(row("r01"), contacts, config, today)!;
  assert.equal(step.bucket, "new_outreach");
  assert.equal(step.due, today);
  assert.match(step.action, /Kabir Mehta/);
  assert.match(step.action, /referral/);
});

test("a second-degree contact is asked for a view, not a referral", () => {
  const step = nextStep(row("r07"), contacts, config, today)!;
  assert.match(step.action, /view of the team, not a referral/);
});

test("with nobody to ask, the hunt is time-boxed and you apply anyway", () => {
  assert.match(nextStep(lead({}), contacts, config, today)!.action, /up to 48 hours/);
  const after = nextStep(lead({ referral_asked_on: "2026-12-09" }), contacts, config, today)!;
  assert.equal(after.bucket, "applications");
  assert.equal(after.due, "2026-12-11");
});

test("one referrer per role: once a referrer is set, the step is to apply with the email they used", () => {
  const step = nextStep(row("r03"), contacts, config, today)!;
  assert.equal(step.bucket, "applications");
  assert.match(step.action, /asha\.verma@example\.com/);
  assert.match(step.action, /Don't ask anyone else/);
});

test("after applying: a hiring manager note the next day, then follow-ups a week apart, then stop", () => {
  assert.equal(nextStep(row("r05"), contacts, config, today)!.due, "2026-12-11");
  const followUp = nextStep(row("r04"), contacts, config, today)!;
  assert.equal(followUp.bucket, "follow_ups");
  assert.equal(followUp.due, "2026-12-16");
  assert.match(nextStep(row("r06"), contacts, config, today)!.action, /move this to dormant/);
});

test("dormant and closed rows have no next step", () => {
  assert.equal(nextStep(row("r10"), contacts, config, today), undefined);
  assert.equal(nextStep(row("r11"), contacts, config, today), undefined);
});

test("your own later date wins over the proposed one", () => {
  const step = nextStep(lead({ referral_asked_on: "2026-12-09", next_date: "2026-12-20" }), contacts, config, today)!;
  assert.equal(step.due, "2026-12-20");
});

test("today's plan keeps one new message per company and respects the caps", () => {
  const plan = planDay(rows, contacts, config, today);
  const outreach = plan.planned.filter((step) => step.bucket === "new_outreach");
  assert.equal(new Set(outreach.map((step) => step.row.company)).size, outreach.length);
  assert.ok(plan.held.some(({ step }) => step.row.id === "r12"), "second Terrapulse role waits a day");
  const tight = planDay(rows, contacts, { ...config, daily_caps: { applications: 1, new_outreach: 1, follow_ups: 1 } }, today);
  assert.equal(tight.planned.filter((step) => step.bucket === "applications").length, 1);
  assert.equal(tight.planned[0].row.score, 84, "highest score first");
});

test("too many overdue rows means reconcile before new work", () => {
  const many = Array.from({ length: 16 }, (_, index): TrackerRow => lead({ id: `o${index}`, company: `Company ${index}`, next_date: "2026-12-01" }));
  assert.equal(planDay(many, [] as Contact[], config, today).reconcile, true);
  assert.equal(planDay(many.slice(0, 15), [] as Contact[], config, today).reconcile, false);
});

test("a bad stage fails loudly", () => {
  assert.throws(() => parseTracker("id,company,role,stage\nz1,Acme,Analyst,maybe\n"), /stage must be one of/);
});
