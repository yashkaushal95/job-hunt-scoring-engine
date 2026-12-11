import { readFileSync } from "node:fs";
import { normalizeText } from "./utils";

/** Limits are style limits you set, except where a platform imposes one; check your own account's limits. */
export interface ChannelRule {
  label: string;
  max_chars?: number;
  max_words?: number;
  note?: string;
}

export interface TemplateRule {
  label: string;
  channel: string;
  /** A first message to someone: ask for views, never for a job or a referral. */
  first_note?: boolean;
  /** {{placeholders}} are filled from the contact, the tracker row, your profile and --set values. */
  text: string;
}

export interface OutreachConfig {
  channels: Record<string, ChannelRule>;
  banned_phrases: string[];
  first_note_job_words: string[];
  templates: Record<string, TemplateRule>;
}

export interface Issue {
  level: "error" | "warning";
  message: string;
}

export interface Draft {
  template: string;
  channel: string;
  text: string;
  issues: Issue[];
}

export function loadOutreachConfig(path?: string): OutreachConfig {
  const file = path ?? new URL("../config/outreach.json", import.meta.url);
  return JSON.parse(readFileSync(file, "utf8")) as OutreachConfig;
}

const PLACEHOLDER = /\{\{\s*([a-z_]+)\s*\}\}/g;

/** Fills {{placeholders}}; any without a value stay in the text and are listed as missing. */
export function fillTemplate(text: string, values: Record<string, string | undefined>) {
  const missing = new Set<string>();
  const filled = text.replace(PLACEHOLDER, (match, key: string) => {
    const value = values[key];
    if (value === undefined || value.trim() === "") {
      missing.add(key);
      return match;
    }
    return value.trim();
  });
  return { text: filled, missing: Array.from(missing) };
}

function phraseHits(text: string, phrases: string[]) {
  const padded = ` ${normalizeText(text)} `;
  return phrases.filter((phrase) => padded.includes(` ${normalizeText(phrase)} `));
}

/** Checks one message against the channel's limits and the outreach rules. Errors must be fixed; warnings are for you to judge. */
export function checkMessage(text: string, channel: string, config: OutreachConfig, options: { firstNote?: boolean } = {}): Issue[] {
  const issues: Issue[] = [];
  const rule = config.channels[channel];
  if (!rule) return [{ level: "error", message: `Unknown channel "${channel}". Known: ${Object.keys(config.channels).join(", ")}.` }];
  const unfilled = Array.from(new Set(Array.from(text.matchAll(PLACEHOLDER), (match) => match[1])));
  if (unfilled.length) issues.push({ level: "error", message: `Fill these first: ${unfilled.join(", ")} (use --set ${unfilled[0]}="...").` });
  const chars = text.length;
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  if (rule.max_chars !== undefined && chars > rule.max_chars) issues.push({ level: "error", message: `${chars} characters; the ${rule.label} limit you set is ${rule.max_chars}.` });
  if (rule.max_words !== undefined && words > rule.max_words) issues.push({ level: "warning", message: `${words} words; keep a ${rule.label} under ${rule.max_words}.` });
  for (const phrase of phraseHits(text, config.banned_phrases)) issues.push({ level: "warning", message: `"${phrase}" reads as generic; say something specific instead.` });
  if (options.firstNote) {
    for (const word of phraseHits(text, config.first_note_job_words)) issues.push({ level: "warning", message: `"${word}" in a first message: ask for their view first; a referral or a CV comes after a good conversation, or when offered.` });
  }
  return issues;
}

export function draftMessage(templateId: string, values: Record<string, string | undefined>, config: OutreachConfig): Draft {
  const template = config.templates[templateId];
  if (!template) throw new Error(`Unknown template "${templateId}". Known: ${Object.keys(config.templates).join(", ")}.`);
  const { text } = fillTemplate(template.text, values);
  return { template: templateId, channel: template.channel, text, issues: checkMessage(text, template.channel, config, { firstNote: template.first_note }) };
}
