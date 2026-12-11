import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadContacts } from "../src/contacts";
import { loadPipelineConfig } from "../src/pipeline";
import { loadProfile } from "../src/profile";
import { scoreWatchList, WatchRubric, rubricForProfile } from "../src/watch";

const watchRubric = JSON.parse(readFileSync("config/company-watch.json", "utf8")) as WatchRubric;
const delhi = loadProfile("profiles/delhi-strategy.json");
const rubric = rubricForProfile(watchRubric, delhi);
const file = JSON.parse(readFileSync("data/companies.json", "utf8")) as { as_of: string; companies: Array<Record<string, unknown>> };
const results = scoreWatchList(file.companies, watchRubric, delhi, loadContacts("examples/contacts.json"), loadPipelineConfig().contact_priority, new Date(`${file.as_of}T12:00:00Z`));
const find = (name: string) => results.find((item) => item.result.name === name)!;

test("the watch rubric's points add up to 100", () => {
  const criteria = rubric.criteria.filter((item) => !item.exclude && (item.points ?? 0) > 0);
  const best = (ids: string[]) => Math.max(...criteria.filter((item) => ids.includes(item.id)).map((item) => item.points ?? 0));
  const cities = best(["home_city", "second_city"]);
  const rest = criteria.filter((item) => !["home_city", "second_city"].includes(item.id)).reduce((sum, item) => sum + (item.points ?? 0), 0);
  const bands = (rubric.bands ?? []).reduce((sum, band) => sum + Math.max(...band.ranges.map((range) => range.points)), 0);
  assert.equal(cities + rest + bands, 100);
});

test("a fresh, well-funded climate company with expansion plans and a contact goes on the list", () => {
  const terrapulse = find("Terrapulse Analytics");
  assert.equal(terrapulse.result.action, "advance");
  assert.equal(terrapulse.contact?.name, "Kabir Mehta");
});

test("a consumer brand is out of scope however well funded", () => {
  const brand = find("Hearthnest");
  assert.equal(brand.result.action, "pass");
  assert.ok(brand.result.blockers.length > 0);
});

test("the watch list follows the profile: rule a stage out and its companies drop", () => {
  const noSeed = { ...delhi, avoid_stages: ["seed"] };
  const scored = scoreWatchList(file.companies, watchRubric, noSeed, [], loadPipelineConfig().contact_priority, new Date(`${file.as_of}T12:00:00Z`));
  const kilnmere = scored.find((item) => item.result.name === "Kilnmere Carbon")!;
  assert.equal(kilnmere.result.action, "pass");
  assert.ok(kilnmere.result.blockers.some((blocker) => blocker.includes("stage")));
});
