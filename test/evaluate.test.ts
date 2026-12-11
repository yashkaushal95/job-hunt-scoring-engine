import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluate, labelForAction, parseLabels } from "../src/evaluate";
import { scoreAll } from "../src/queue";
import { delhi, jobs, now, sources } from "./helpers";

test("labels parse with quoted commas and skip blank rows", () => {
  const rows = parseLabels('job_id,label,note\nj01,apply,"great fit, apply"\nj02,,\nj03,Review,\n');
  assert.deepEqual(rows, [
    { job_id: "j01", label: "apply", note: "great fit, apply" },
    { job_id: "j03", label: "review", note: "" }
  ]);
});

test("an unknown label is rejected", () => {
  assert.throws(() => parseLabels("job_id,label\nj01,maybe\n"), /Unknown label/);
});

test("engine routes map onto the four reviewer labels", () => {
  assert.equal(labelForAction("apply_today"), "apply");
  assert.equal(labelForAction("network_first"), "review");
  assert.equal(labelForAction("monitor"), "monitor");
  assert.equal(labelForAction("ignore"), "ignore");
});

test("labels that copy the engine agree completely", () => {
  const labels = scoreAll(jobs, sources, delhi, { now }).map((item) => ({ job_id: item.job.id ?? "", label: labelForAction(item.result.recommended_action), note: "" }));
  const report = evaluate(jobs, sources, delhi, labels, { now }, 5);
  assert.equal(report.exact_agreement, 1);
  assert.equal(report.kappa, 1);
  assert.equal(report.disagreements.length, 0);
});
