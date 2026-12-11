import { test } from "node:test";
import assert from "node:assert/strict";
import { assessJob } from "../src/assess";
import { loadContacts } from "../src/contacts";
import { loadOpportunityConfig } from "../src/opportunity";
import { scoreAll } from "../src/queue";
import { berlin, delhi, job, jobs, now, sourceFor, sources } from "./helpers";

const config = loadOpportunityConfig();
const contacts = loadContacts("examples/contacts.json");
const assess = (id: string, profile = delhi, extra = {}) => assessJob(job(id), sourceFor(job(id)), profile, { now, opportunity: config, ...extra });

test("every variant splits exactly 100 points", () => {
  for (const [id, variant] of Object.entries(config.variants)) {
    const total = Object.values(variant.weights).reduce((sum, value) => sum + (value ?? 0), 0);
    assert.equal(total, 100, `${id} weights add up to ${total}`);
  }
});

test("scores stay between 0 and 100 and components never exceed their maximum", () => {
  for (const item of scoreAll(jobs, sources, delhi, { now, opportunity: config, contacts })) {
    assert.ok(item.opportunity.total >= 0 && item.opportunity.total <= 100, `${item.job.id}: ${item.opportunity.total}`);
    for (const component of item.opportunity.components) assert.ok(component.points <= component.max, `${item.job.id} ${component.id}`);
  }
});

test("the variant follows where the role is and who employs you", () => {
  assert.equal(assess("j01").opportunity.variant, "home");
  assert.equal(assess("j06").opportunity.variant, "abroad");
  assert.equal(assess("j09").opportunity.variant, "global_employer");
  assert.equal(assess("j06", berlin).opportunity.variant, "home", "Berlin is home for the Berlin persona");
});

test("a foreign employer hiring through an employer of record earns less bridge credit", () => {
  const bridge = (id: string) => assess(id).opportunity.components.find((component) => component.id === "bridge");
  assert.equal(bridge("j09")?.points, 15, "UK headquarters, local entity, works with headquarters");
  assert.ok((bridge("j21")?.points ?? 99) < 10, "employer of record");
});

test("a warm contact adds points; an alum counts for less than a former colleague", () => {
  const without = assess("j01").opportunity;
  const withContacts = assess("j01", delhi, { contacts }).opportunity;
  const warm = (id: string) => assess(id, delhi, { contacts }).opportunity.components.find((component) => component.id === "warm_path")?.points ?? 0;
  assert.ok(withContacts.total > without.total);
  assert.ok(without.flags.includes("no_warm_contact"));
  assert.ok(warm("j01") > warm("j09"), "former colleague at j01, alum at j09");
});

test("your own call replaces the default", () => {
  const points = (yourCalls?: Record<string, number>) => assess("j01", delhi, { yourCalls }).opportunity.components.find((component) => component.id === "your_call")?.points;
  assert.equal(points(), 7.5);
  assert.equal(points({ j01: 10 }), 15);
  assert.equal(points({ j01: 0 }), 0);
});

test("freshness falls with age", () => {
  const fresh = (id: string) => assess(id).opportunity.components.find((component) => component.id === "freshness")?.points;
  assert.equal(fresh("j11"), 10, "posted 3 days before the reference date");
  assert.equal(fresh("j36"), 3, "posted in September");
});

test("a role abroad in a place you did not list earns no location points", () => {
  const location = assess("j30").opportunity.components.find((component) => component.id === "location");
  assert.equal(location?.points, 0, "Jakarta is not on the Delhi persona's lists");
});

test("the opportunity score never changes the fit route", () => {
  for (const item of scoreAll(jobs, sources, delhi, { now, opportunity: config, contacts, yourCalls: { j01: 0, j09: 10 } })) {
    const plain = scoreAll([item.job], sources, delhi, { now, opportunity: config })[0];
    assert.equal(item.result.recommended_action, plain.result.recommended_action, item.job.id);
  }
});
