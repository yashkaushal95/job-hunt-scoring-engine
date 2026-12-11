import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { assessJob } from "../src/assess";
import { checkPay, convertPeriod } from "../src/money";
import { NormalizedJob, Salary } from "../src/types";
import { berlin, delhi, now, sources } from "./helpers";

const demo = JSON.parse(readFileSync("data/jobs-pay-demo.json", "utf8")) as { jobs: NormalizedJob[] };
const payJob = (id: string) => {
  const found = demo.jobs.find((item) => item.id === id);
  if (!found) throw new Error(`no job ${id}`);
  return found;
};
const assess = (id: string, profile = delhi) => {
  const item = payJob(id);
  return assessJob(item, sources.find((source) => source.id === item.source_id)!, profile, { now });
};
const withSalary = (salary?: Salary): NormalizedJob => ({ ...payJob("p01"), salary });

test("monthly and yearly figures convert both ways", () => {
  assert.equal(convertPeriod(100, "month", "year"), 1200);
  assert.equal(convertPeriod(1200, "year", "month"), 100);
});

test("pay is compared on the top of the stated range", () => {
  assert.equal(checkPay(withSalary(), delhi).status, "not_stated");
  assert.equal(checkPay(withSalary({ min: 1500000, max: 1900000, currency: "INR", period: "year" }), delhi).status, "below_walk_away");
  assert.equal(checkPay(withSalary({ min: 1500000, max: 2200000, currency: "INR", period: "year" }), delhi).status, "below_target");
  assert.equal(checkPay(withSalary({ min: 200000, max: 250000, currency: "INR", period: "month" }), delhi).status, "meets_target");
  assert.equal(checkPay(withSalary({ max: 90000, currency: "EUR", period: "year" }), delhi).status, "not_comparable", "currencies are never converted");
});

test("pay below the walk-away routes a role to ignore, whatever its fit", () => {
  const result = assess("p02");
  assert.equal(result.pay.status, "below_walk_away");
  assert.equal(result.result.recommended_action, "ignore");
  assert.equal(result.opportunity.gate, "pay_below_walk_away");
  assert.equal(result.opportunity.shortlist, false);
});

test("pay below a permit floor moves a shortlisted role abroad to monitor", () => {
  const result = assess("p04");
  assert.equal(result.permit.status, "below_floor");
  assert.equal(result.result.recommended_action, "monitor");
  assert.ok(result.permit.notes.some((note) => note.includes("sponsor list")));
});

test("permit floors without a verified date are flagged", () => {
  const result = assess("p03");
  assert.equal(result.permit.status, "meets_floor");
  assert.ok(result.permit.notes.some((note) => note.includes("no verified date")));
});

test("no permit check for roles in your home market", () => {
  assert.equal(assess("p01").permit.status, "not_needed");
  assert.equal(assess("p03", berlin).permit.status, "not_needed", "Berlin is home for the Berlin persona");
});
