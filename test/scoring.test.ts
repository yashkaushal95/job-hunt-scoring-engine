import { test } from "node:test";
import assert from "node:assert/strict";
import { scoreJob } from "../src/scoring";
import { validateProfile } from "../src/profile";
import { berlin, delhi, job, now, sourceFor } from "./helpers";

const score = (id: string, profile = delhi) => scoreJob(job(id), sourceFor(job(id)), profile, { now });

test("a hard local-language requirement blocks a profile without that language, not one with it", () => {
  const forDelhi = score("j05", delhi);
  const forBerlin = score("j05", berlin);
  assert.equal(forDelhi.language_risk, true);
  assert.equal(forDelhi.recommended_action, "monitor");
  assert.equal(forBerlin.language_risk, false);
  assert.equal(forBerlin.recommended_action, "apply_today");
});

test("a visa blocker in the posting is red and never reaches apply", () => {
  const result = score("j28");
  assert.equal(result.immigration_indicator, "Red");
  assert.ok(result.risk_flags.includes("work_authorization_blocker"));
  assert.notEqual(result.recommended_action, "apply_today");
});

test("a function the profile excludes is ignored", () => {
  assert.equal(score("j12").recommended_action, "ignore");
  assert.equal(score("j02").recommended_action, "ignore");
});

test("a remote role tied to another country is not treated as remote from home", () => {
  const result = score("j39");
  assert.equal(result.immigration_indicator, "Amber-Red");
  assert.ok(result.risk_flags.includes("us_work_authorization_risk"));
});

test("a remote role in the home country is compatible", () => {
  assert.equal(score("j21").immigration_indicator, "Amber-Green");
});

test("seniority titles match whole words only", () => {
  assert.notEqual(score("j30").seniority_tag, "executive_level");
  assert.equal(score("j34").seniority_tag, "executive_level");
  assert.equal(score("j14").seniority_tag, "internship_low_value");
});

test("founder's office and chief of staff titles are strategy roles, not admin", () => {
  assert.equal(score("j03").function_category, "target_function");
  assert.equal(score("j37").function_category, "target_function");
  assert.equal(score("j08").function_category, "executive_assistant_admin");
});

test("a posting older than 60 days is flagged stale against the reference date", () => {
  assert.ok(score("j36").risk_flags.includes("stale"));
  assert.ok(!score("j09").risk_flags.includes("stale"));
});

test("pedigree screening is flagged only for profiles that ask for it", () => {
  assert.ok(score("j07", delhi).risk_flags.includes("pedigree_filter_signal"));
  assert.ok(!score("j07", berlin).risk_flags.includes("pedigree_filter_signal"));
});

test("scores are deterministic for a fixed reference date", () => {
  assert.deepEqual(score("j01"), score("j01"));
});

test("a profile with missing fields fails loudly", () => {
  assert.throws(() => validateProfile({ id: "x", name: "x" }), /Invalid profile/);
});
