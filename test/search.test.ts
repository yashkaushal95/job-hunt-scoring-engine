import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assessJob } from "../src/assess";
import { loadProfile } from "../src/profile";
import { scoreAll } from "../src/queue";
import { validateSearch } from "../src/search";
import { scoreJob, yearRanges } from "../src/scoring";
import { NormalizedJob, Source } from "../src/types";
import { delhi, job, jobs, now, sourceFor, sources } from "./helpers";

const engineer = loadProfile("profiles/bengaluru-engineering.json");
const engineering = JSON.parse(readFileSync("data/jobs-engineering.json", "utf8")) as { jobs: NormalizedJob[] };
const allSources = JSON.parse(readFileSync("data/sources.json", "utf8")) as Source[];
const eng = (id: string) => {
  const found = engineering.jobs.find((item) => item.id === id)!;
  return assessJob(found, allSources.find((source) => source.id === found.source_id)!, engineer, { now });
};

test("year ranges are read as written", () => {
  assert.deepEqual(yearRanges("3-5 years in consulting"), [{ min: 3, max: 5 }]);
  assert.deepEqual(yearRanges("3 to 5 years"), [{ min: 3, max: 5 }]);
  assert.deepEqual(yearRanges("5+ years of production engineering"), [{ min: 5, max: Infinity }]);
  assert.deepEqual(yearRanges("at least 4 years"), [{ min: 4, max: 4 }]);
  assert.deepEqual(yearRanges("no years mentioned"), []);
});

test("seniority is read against your own years", () => {
  const posting = job("j37"); // asks 6-9 years
  const read = (years: number) => scoreJob(posting, sourceFor(posting), { ...delhi, experience: { years } }, { now }).seniority_tag;
  assert.equal(read(7), "target_seniority");
  assert.equal(read(5), "senior_but_possible");
  assert.equal(read(3), "too_senior");
  assert.equal(scoreJob(job("j33"), sourceFor(job("j33")), delhi, { now }).seniority_tag, "too_junior", "0-1 years against 7");
});

test("a role far below your level does not reach apply today", () => {
  const route = scoreJob(job("j33"), sourceFor(job("j33")), delhi, { now }).recommended_action;
  assert.equal(route, "monitor");
});

test("the same postings route differently under a different search", () => {
  const byEngineer = Object.fromEntries(scoreAll(jobs, sources, engineer, { now }).map((item) => [item.job.id, item.result.recommended_action]));
  const byStrategist = Object.fromEntries(scoreAll(jobs, sources, delhi, { now }).map((item) => [item.job.id, item.result.recommended_action]));
  assert.equal(byEngineer.j04, "apply_today", "a backend role is the engineer's target");
  assert.equal(byStrategist.j04, "monitor", "and only worth monitoring for the strategist");
  assert.equal(byEngineer.j01, "ignore", "a strategy role is set aside by the engineering search");
  assert.equal(byStrategist.j01, "apply_today");
});

test("company stage and type preferences gate and score", () => {
  const seed = eng("e06");
  assert.equal(seed.result.recommended_action, "ignore");
  assert.equal(seed.opportunity.gate, "company_stage_excluded");
  const company = eng("e01").opportunity.components.find((component) => component.id === "company");
  assert.equal(company?.points, 10, "series c and a target company type");
  const strategist = assessJob(job("j01"), sourceFor(job("j01")), delhi, { now }).opportunity;
  assert.ok(!strategist.components.some((component) => component.id === "company"), "off unless the rubric gives it points");
});

test("a profile that targets a track its search does not define fails loudly", () => {
  const dir = mkdtempSync(join(tmpdir(), "profile-"));
  const path = join(dir, "bad.json");
  const profile = JSON.parse(readFileSync("profiles/bengaluru-engineering.json", "utf8"));
  profile.target_tracks = ["Payments and fintech", "Climate VC / Investment"];
  writeFileSync(path, JSON.stringify(profile));
  assert.throws(() => loadProfile(path), /tracks not in the search "software-engineering": Climate VC \/ Investment/);
});

test("a search definition that leaves a function without a role fails loudly", () => {
  const search = JSON.parse(readFileSync("searches/software-engineering.json", "utf8"));
  delete search.functions.roles.data_engineering;
  assert.throws(() => validateSearch(search, "test"), /no role for "data_engineering"/);
});
