import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RubricConfig, scoreRecord } from "../src/rubric";

const rubric = JSON.parse(readFileSync("deals/climate-seed-thesis.json", "utf8")) as RubricConfig;
const deals = (JSON.parse(readFileSync("deals/startups.json", "utf8")) as { deals: Array<Record<string, unknown>> }).deals;
const run = (id: string) => scoreRecord(deals.find((deal) => deal.id === id)!, rubric);

test("an excluded term passes the company over, with the reason", () => {
  const result = run("coralmint");
  assert.equal(result.action, "pass");
  assert.ok(result.blockers.some((blocker) => blocker.includes("crypto")));
});

test("a missing required criterion passes the company over", () => {
  const result = run("brightbarn");
  assert.equal(result.action, "pass");
  assert.ok(result.blockers.some((blocker) => blocker.includes("not found")));
});

test("round size bands add and subtract points", () => {
  assert.ok(run("feederline").hits.some((hit) => hit.id === "round_size" && hit.points === 10));
  assert.ok(run("slagless").hits.some((hit) => hit.id === "round_size" && hit.points === -10));
});

test("a company that fits every criterion advances", () => {
  assert.equal(run("feederline").action, "advance");
});

test("phrases match whole words only", () => {
  const result = scoreRecord({ id: "x", name: "x", hq: "India", stage: "Seed", one_liner: "Seven devices", description: "", sector: "", business_model: "", traction: "" }, rubric);
  assert.ok(!result.hits.some((hit) => hit.id === "sector"), "'ev' must not match inside 'seven' or 'devices'");
});
