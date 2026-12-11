import { test } from "node:test";
import assert from "node:assert/strict";
import { checkMessage, draftMessage, fillTemplate, loadOutreachConfig } from "../src/outreach";

const config = loadOutreachConfig();

test("placeholders fill, and missing ones are listed", () => {
  const { text, missing } = fillTemplate("Hi {{first_name}}, about {{role}} at {{company}}", { first_name: "Kabir", company: "Terrapulse" });
  assert.equal(text, "Hi Kabir, about {{role}} at Terrapulse");
  assert.deepEqual(missing, ["role"]);
});

test("an unfilled placeholder is an error", () => {
  const draft = draftMessage("follow_up", { role: "Strategy Manager" }, config);
  assert.ok(draft.issues.some((issue) => issue.level === "error" && issue.message.includes("to_name")));
});

test("a connection note over the channel limit is an error", () => {
  const issues = checkMessage("x".repeat(301), "linkedin_note", config);
  assert.ok(issues.some((issue) => issue.level === "error" && issue.message.includes("301 characters")));
});

test("generic phrases and a job ask in a first note are flagged", () => {
  const issues = checkMessage("Hi Priya, could I pick your brain? Could you refer me?", "linkedin_note", config, { firstNote: true });
  assert.ok(issues.some((issue) => issue.message.includes("pick your brain")));
  assert.ok(issues.some((issue) => issue.message.includes("refer me")));
});

test("a specific note within the limit passes", () => {
  const draft = draftMessage("connection_note", { first_name: "Daniel", shared_context: "we share two connections in the climate fund world", role: "Commercial Strategy Manager", company: "Carbonledger", proof_point: "I ran the monthly operating review at an energy company" }, config);
  assert.deepEqual(draft.issues, []);
  assert.ok(draft.text.length <= 300);
});
