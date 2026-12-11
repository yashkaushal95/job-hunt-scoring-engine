import { performance } from "node:perf_hooks";
import { AssessOptions } from "./assess";
import { scoreAll, ScoredJob } from "./queue";
import { JobSearchProfile, NormalizedJob, RecommendedAction, Source } from "./types";
import { parseCsv } from "./utils";

export const LABELS = ["apply", "review", "monitor", "ignore"] as const;
export type Label = (typeof LABELS)[number];

export interface LabelRow {
  job_id: string;
  label: Label;
  note: string;
}

/** The engine's five routes mapped onto the four labels a reviewer gives. */
export function labelForAction(action: RecommendedAction | undefined): Label {
  if (action === "apply_today") return "apply";
  if (action === "review_today" || action === "network_first") return "review";
  if (action === "ignore") return "ignore";
  return "monitor";
}

/** Reads job_id,label,note rows. Rows with an empty label are skipped. Quoted fields may hold commas. */
export function parseLabels(csv: string): LabelRow[] {
  const rows = parseCsv(csv);
  const header = rows.shift()?.map((cell) => cell.trim().toLowerCase()) ?? [];
  const idIndex = header.indexOf("job_id");
  const labelIndex = header.indexOf("label");
  const noteIndex = header.indexOf("note");
  if (idIndex < 0 || labelIndex < 0) throw new Error("Labels file needs job_id and label columns.");
  const out: LabelRow[] = [];
  for (const row of rows) {
    const label = (row[labelIndex] ?? "").trim().toLowerCase();
    if (!label) continue;
    if (!(LABELS as readonly string[]).includes(label)) throw new Error(`Unknown label "${label}" for ${row[idIndex]}. Use one of: ${LABELS.join(", ")}.`);
    out.push({ job_id: (row[idIndex] ?? "").trim(), label: label as Label, note: noteIndex >= 0 ? (row[noteIndex] ?? "").trim() : "" });
  }
  return out;
}

export interface Disagreement {
  job_id: string;
  title: string;
  company: string;
  human: Label;
  engine: Label;
  score: number;
  why: string;
  risks: string[];
  note: string;
}

export interface EvalReport {
  labelled: number;
  exact_agreement: number;
  shortlist_agreement: number;
  kappa: number;
  confusion: Record<Label, Record<Label, number>>;
  disagreements: Disagreement[];
  /** Mean opportunity score of the postings the reviewer gave each label; it should fall from apply to ignore. */
  priority_by_label: Record<Label, { count: number; mean: number }>;
  timing: { runs: number; jobs: number; ms_per_run: number; ms_per_1000_jobs: number };
}

const SHORTLIST: Label[] = ["apply", "review"];

/** Agreement between the engine and one reviewer's labels, plus how long a full scoring pass takes. */
export function evaluate(jobs: NormalizedJob[], sources: Source[], profile: JobSearchProfile, labels: LabelRow[], options: AssessOptions = {}, runs = 200): EvalReport {
  const scored = scoreAll(jobs, sources, profile, options);
  const byId = new Map<string, ScoredJob>(scored.map((item) => [item.job.id ?? "", item]));
  const confusion = Object.fromEntries(LABELS.map((h) => [h, Object.fromEntries(LABELS.map((e) => [e, 0]))])) as Record<Label, Record<Label, number>>;
  const disagreements: Disagreement[] = [];
  let exact = 0;
  let shortlist = 0;
  const priority = Object.fromEntries(LABELS.map((label) => [label, { count: 0, sum: 0 }])) as Record<Label, { count: number; sum: number }>;

  for (const row of labels) {
    const item = byId.get(row.job_id);
    if (!item) throw new Error(`Label for unknown job id "${row.job_id}".`);
    const engine = labelForAction(item.result.recommended_action);
    confusion[row.label][engine] += 1;
    priority[row.label].count += 1;
    priority[row.label].sum += item.opportunity.total;
    if (engine === row.label) exact += 1;
    if (SHORTLIST.includes(engine) === SHORTLIST.includes(row.label)) shortlist += 1;
    if (engine !== row.label) {
      disagreements.push({
        job_id: row.job_id,
        title: item.job.role_title,
        company: item.job.company_name,
        human: row.label,
        engine,
        score: item.result.total_score,
        why: item.result.why_ranked ?? "",
        risks: item.result.main_risk_factors ?? [],
        note: row.note
      });
    }
  }

  const n = labels.length;
  const observed = n ? exact / n : 0;
  let expected = 0;
  for (const label of LABELS) {
    const humanTotal = LABELS.reduce((sum, e) => sum + confusion[label][e], 0);
    const engineTotal = LABELS.reduce((sum, h) => sum + confusion[h][label], 0);
    expected += n ? (humanTotal / n) * (engineTotal / n) : 0;
  }
  const kappa = expected < 1 ? (observed - expected) / (1 - expected) : 1;

  // Time a full scoring pass; the first runs warm up the JIT and are not counted.
  for (let i = 0; i < 20; i += 1) scoreAll(jobs, sources, profile, options);
  const start = performance.now();
  for (let i = 0; i < runs; i += 1) scoreAll(jobs, sources, profile, options);
  const msPerRun = (performance.now() - start) / runs;

  return {
    labelled: n,
    exact_agreement: observed,
    shortlist_agreement: n ? shortlist / n : 0,
    kappa,
    confusion,
    disagreements,
    priority_by_label: Object.fromEntries(LABELS.map((label) => [label, { count: priority[label].count, mean: priority[label].count ? priority[label].sum / priority[label].count : 0 }])) as Record<Label, { count: number; mean: number }>,
    timing: { runs, jobs: jobs.length, ms_per_run: msPerRun, ms_per_1000_jobs: jobs.length ? (msPerRun / jobs.length) * 1000 : 0 }
  };
}
