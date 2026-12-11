import { normalizeText } from "./utils";

/**
 * A small, generic version of the job scorer's pattern: weighted signals, hard gates and
 * plain-language reasons, read from a config file. Used here for the deal-screening demo.
 */
export interface RubricCriterion {
  id: string;
  label: string;
  /** Record fields to read. Defaults to the rubric's text_fields. */
  fields?: string[];
  /** Words or phrases, matched as whole words after normalising case and punctuation. */
  any: string[];
  /** Points added when any phrase matches. Negative for a penalty. */
  points?: number;
  /** If no phrase matches, the record is passed over. */
  required?: boolean;
  /** If any phrase matches, the record is passed over. */
  exclude?: boolean;
}

export interface RubricBand {
  id: string;
  label: string;
  /** A numeric field on the record. */
  field: string;
  /** Checked in order; `min` is inclusive and `max` exclusive. */
  ranges: Array<{ min?: number; max?: number; points: number; note: string }>;
}

export interface RubricConfig {
  id: string;
  name: string;
  description: string;
  text_fields: string[];
  criteria: RubricCriterion[];
  bands?: RubricBand[];
  routing: { advance_at: number; review_at: number };
}

export type RubricAction = "advance" | "review" | "pass";

export interface RubricHit {
  id: string;
  label: string;
  points: number;
  evidence: string;
}

export interface RubricResult {
  id: string;
  name: string;
  total: number;
  action: RubricAction;
  hits: RubricHit[];
  blockers: string[];
  reasons: string[];
}

function firstMatch(text: string, phrases: string[]) {
  const padded = ` ${text} `;
  return phrases.find((phrase) => {
    const normalized = normalizeText(phrase);
    return normalized.length > 0 && padded.includes(` ${normalized} `);
  });
}

function readText(record: Record<string, unknown>, fields: string[]) {
  return normalizeText(fields.map((field) => String(record[field] ?? "")).join(" "));
}

export function scoreRecord(record: Record<string, unknown>, rubric: RubricConfig): RubricResult {
  const hits: RubricHit[] = [];
  const blockers: string[] = [];

  for (const criterion of rubric.criteria) {
    const text = readText(record, criterion.fields ?? rubric.text_fields);
    const match = firstMatch(text, criterion.any);
    if (criterion.exclude) {
      if (match) blockers.push(`${criterion.label}: "${match}"`);
      continue;
    }
    if (!match) {
      if (criterion.required) blockers.push(`${criterion.label}: not found`);
      continue;
    }
    if (criterion.points) hits.push({ id: criterion.id, label: criterion.label, points: criterion.points, evidence: match });
  }

  for (const band of rubric.bands ?? []) {
    const value = Number(record[band.field]);
    if (!Number.isFinite(value)) continue;
    const range = band.ranges.find((item) => (item.min === undefined || value >= item.min) && (item.max === undefined || value < item.max));
    if (range && range.points) hits.push({ id: band.id, label: band.label, points: range.points, evidence: `${value}: ${range.note}` });
  }

  const total = Math.max(0, Math.min(100, hits.reduce((sum, hit) => sum + hit.points, 0)));
  const action: RubricAction = blockers.length ? "pass" : total >= rubric.routing.advance_at ? "advance" : total >= rubric.routing.review_at ? "review" : "pass";
  const reasons = [
    ...blockers.map((blocker) => `gate: ${blocker}`),
    ...hits
      .slice()
      .sort((a, b) => Math.abs(b.points) - Math.abs(a.points))
      .map((hit) => `${hit.points > 0 ? "+" : ""}${hit.points} ${hit.label} (${hit.evidence})`)
  ];
  return { id: String(record.id ?? ""), name: String(record.name ?? ""), total, action, hits, blockers, reasons };
}
