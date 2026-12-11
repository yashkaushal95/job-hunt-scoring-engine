import { readFileSync } from "node:fs";
import { bestContact, Contact, Relation } from "./contacts";
import { PermitCheck } from "./money";
import { FunctionPreference, ImmigrationIndicator, JobSearchProfile, LocationPreference, NormalizedJob, ScoreResult, SeniorityTag, Source } from "./types";
import { daysAgo, normalizeText, wholeWordMatches } from "./utils";

export type VariantId = "home" | "global_employer" | "abroad";
export type ComponentId = "function" | "seniority" | "sector" | "company" | "your_call" | "location" | "bridge" | "warm_path" | "freshness";

/**
 * The 100-point opportunity score. Each variant splits 100 points across components; each component
 * earns a fraction of its points from the tables below. Edit config/opportunity.json to change either.
 */
export interface OpportunityConfig {
  id: string;
  name: string;
  description: string;
  variants: Record<VariantId, { label: string; weights: Partial<Record<ComponentId, number>> }>;
  fractions: {
    function: Record<FunctionPreference, number>;
    /** Cap for roles whose function the search sets at monitor or ignore. */
    off_function_cap: number;
    seniority: Partial<Record<SeniorityTag, number>>;
    seniority_unknown: number;
    sector: { first_choice: number; second_choice: number; other: number };
    location: Record<LocationPreference, number>;
    /** For roles abroad, location is scored by the work-permit indicator. */
    location_abroad: Record<ImmigrationIndicator, number>;
    bridge: { local_entity_global_scope: number; local_entity_move_later: number; local_entity_other: number; employer_of_record: number; contractor: number; unknown: number };
    warm_path: Partial<Record<Relation, number>>;
    freshness: { bands: Array<{ max_days: number; fraction: number }>; older_or_undated: number };
    /** Used when you have not given your own call (0 to 10) for a role. */
    your_call_default: number;
    /** Company stage and type against preferred_stages and target_company_types. Scored only where a variant gives it points. */
    company?: { preferred_stage: number; stage_unknown: number; other_stage: number; target_type: number; other_type: number };
  };
  thresholds: { shortlist: number };
  bands: Array<{ min: number; label: string }>;
}

export interface OpportunityComponent {
  id: ComponentId;
  label: string;
  points: number;
  max: number;
  why: string;
}

export interface Opportunity {
  variant: VariantId;
  variant_label: string;
  total: number;
  band: string;
  shortlist: boolean;
  components: OpportunityComponent[];
  flags: string[];
  warm_contact?: Contact;
  /** Set when a pay or permit gate moved the role off the shortlist, whatever its score. */
  gate?: string;
}

export interface OpportunityContext {
  contacts?: Contact[];
  /** Your own read of the role, 0 to 10. */
  yourCall?: number;
  permit?: PermitCheck;
  now?: Date;
}

const LABELS: Record<ComponentId, string> = {
  function: "Function",
  seniority: "Seniority",
  sector: "Sector",
  company: "Company stage and type",
  your_call: "Your call",
  location: "Location",
  bridge: "Bridge to a later move",
  warm_path: "Warm path",
  freshness: "Freshness"
};


function sameWords(a: string | undefined, b: string) {
  return normalizeText(a ?? "") === normalizeText(b);
}

function companyFraction(source: Source, profile: JobSearchProfile, config: OpportunityConfig) {
  const table = config.fractions.company ?? { preferred_stage: 1, stage_unknown: 0.5, other_stage: 0.2, target_type: 1, other_type: 0.3 };
  const parts: number[] = [];
  const why: string[] = [];
  const stages = profile.preferred_stages ?? [];
  if (stages.length) {
    if (!source.stage) {
      parts.push(table.stage_unknown);
      why.push("stage unknown");
    } else if (stages.some((stage) => sameWords(source.stage, stage))) {
      parts.push(table.preferred_stage);
      why.push(`${source.stage} (a stage you prefer)`);
    } else {
      parts.push(table.other_stage);
      why.push(`${source.stage} (not a stage you listed)`);
    }
  }
  const types = profile.target_company_types ?? [];
  if (types.length) {
    const match = types.some((type) => sameWords(source.company_type, type));
    parts.push(match ? table.target_type : table.other_type);
    why.push(`${source.company_type}${match ? " (a type you target)" : " (not a type you listed)"}`);
  }
  if (!parts.length) return { fraction: table.stage_unknown, why: "no stage or type preferences in your profile" };
  return { fraction: parts.reduce((sum, part) => sum + part, 0) / parts.length, why: why.join("; ") };
}

export function loadOpportunityConfig(path?: string): OpportunityConfig {
  const file = path ?? new URL("../config/opportunity.json", import.meta.url);
  return JSON.parse(readFileSync(file, "utf8")) as OpportunityConfig;
}

function inList(value: string | undefined, list: string[] | undefined) {
  return Boolean(value && list?.length && wholeWordMatches(value, list).length);
}

/** home: a role in your home market; abroad: needs a move and a permit; global_employer: a foreign company's role at home. */
export function variantFor(result: ScoreResult, source: Source, profile: JobSearchProfile): VariantId {
  const home = profile.immigration_rules.no_penalty_countries;
  const country = result.location_country ?? "";
  const atHome = result.remote_from_home || !country || country === "Unknown" || inList(country, home);
  if (!atHome) return "abroad";
  if (source.hq_country && !inList(source.hq_country, home)) return "global_employer";
  return "home";
}

function sectorFraction(job: NormalizedJob, source: Source, result: ScoreResult, profile: JobSearchProfile, config: OpportunityConfig) {
  const first = result.sector_matches ?? [];
  if (first.length) return { fraction: config.fractions.sector.first_choice, why: `first-choice sector (${first.slice(0, 2).join(", ")})` };
  const text = `${job.role_title} ${job.description} ${source.sector} ${source.keywords.join(" ")}`;
  const second = wholeWordMatches(text, profile.secondary_sectors ?? []);
  if (second.length) return { fraction: config.fractions.sector.second_choice, why: `second-choice sector (${second.slice(0, 2).join(", ")})` };
  return { fraction: config.fractions.sector.other, why: "outside your sector lists" };
}

function bridgeFraction(source: Source, profile: JobSearchProfile, config: OpportunityConfig) {
  const table = config.fractions.bridge;
  const setup = source.hiring_setup ?? "unknown";
  if (setup === "local_entity") {
    if (inList(source.hq_country, profile.move_later_to)) {
      return source.scope === "global"
        ? { fraction: table.local_entity_global_scope, why: `${source.hq_country} headquarters, local entity, works with headquarters` }
        : { fraction: table.local_entity_move_later, why: `${source.hq_country} headquarters, local entity` };
    }
    return { fraction: table.local_entity_other, why: `foreign headquarters (${source.hq_country}), local entity` };
  }
  if (setup === "employer_of_record") return { fraction: table.employer_of_record, why: "hired through an employer of record, which usually does not count as time with the company" };
  if (setup === "contractor") return { fraction: table.contractor, why: "contractor role, which usually does not count as time with the company" };
  return { fraction: table.unknown, why: "hiring setup unknown: check whether the company has its own local entity" };
}

/** Scores how worth pursuing a role is, out of 100, on top of the engine's fit route. */
export function scoreOpportunity(job: NormalizedJob, source: Source, result: ScoreResult, profile: JobSearchProfile, config: OpportunityConfig, context: OpportunityContext = {}): Opportunity {
  const now = context.now ?? new Date();
  const variant = variantFor(result, source, profile);
  const weights = config.variants[variant].weights;
  const table = config.fractions;
  const components: OpportunityComponent[] = [];
  const flags: string[] = [];
  const add = (id: ComponentId, fraction: number, why: string) => {
    const max = weights[id] ?? 0;
    if (!max) return;
    const clamped = Math.max(0, Math.min(1, fraction));
    components.push({ id, label: id === "location" && variant === "abroad" ? "Location and permit" : LABELS[id], points: Math.round(clamped * max * 10) / 10, max, why });
  };

  const preference = result.function_preference ?? "neutral";
  let functionFraction = table.function[preference];
  let functionWhy = `${preference} function for this profile`;
  if (result.function_role === "monitor" || result.function_role === "ignore") {
    functionFraction = Math.min(functionFraction, table.off_function_cap);
    functionWhy += `; reads as ${(result.function_category ?? "another function").replaceAll("_", " ")}, which this search sets at ${result.function_role}`;
  }
  add("function", functionFraction, functionWhy);

  const tag = result.seniority_tag;
  add("seniority", tag ? table.seniority[tag] ?? table.seniority_unknown : table.seniority_unknown, tag ? tag.replaceAll("_", " ") : "not stated");

  const sector = sectorFraction(job, source, result, profile, config);
  add("sector", sector.fraction, sector.why);

  if (weights.company) {
    const company = companyFraction(source, profile, config);
    add("company", company.fraction, company.why);
  }

  if (context.yourCall === undefined) {
    add("your_call", table.your_call_default, "not set yet: give the role your own 0 to 10");
    flags.push("your_call_not_set");
  } else add("your_call", context.yourCall / 10, `your call: ${context.yourCall} of 10`);

  if (variant === "abroad") {
    const indicator = result.immigration_indicator ?? "Unknown";
    let fraction = table.location_abroad[indicator] ?? table.location_abroad.Unknown;
    let why = `permit route reads ${indicator}`;
    const listed = result.location_preference === "preferred" || result.location_preference === "acceptable";
    if (!listed) {
      fraction = 0;
      why = `${result.location_country ?? "this location"} is not on your location lists`;
    } else if (context.permit?.status === "below_floor") {
      fraction = 0;
      why = "stated pay is below the permit floor";
    } else if (context.permit?.status === "no_rule") {
      why += "; no permit rule in your profile for this country";
      flags.push("no_permit_rule");
    }
    add("location", fraction, why);
  } else add("location", table.location[result.location_preference ?? "other"], `${result.location_preference ?? "other"} location${result.remote_from_home ? " (remote from home)" : ""}`);

  if (variant === "global_employer") {
    const bridge = bridgeFraction(source, profile, config);
    add("bridge", bridge.fraction, bridge.why);
  }

  const contact = bestContact(job.company_name, context.contacts ?? [], table.warm_path);
  if (contact) add("warm_path", table.warm_path[contact.relation] ?? 0, `${contact.name} (${contact.relation.replaceAll("_", " ")})`);
  else {
    add("warm_path", 0, "nobody on your contacts list here yet");
    flags.push("no_warm_contact");
  }

  const age = job.posted_at ? daysAgo(job.posted_at, now) : undefined;
  const band = age === undefined || age < 0 ? undefined : table.freshness.bands.find((item) => age <= item.max_days);
  add("freshness", band ? band.fraction : table.freshness.older_or_undated, age === undefined ? "posting date unknown" : `posted ${age} days ago`);

  const total = Math.round(components.reduce((sum, component) => sum + component.points, 0));
  const scoreBand = config.bands.slice().sort((a, b) => b.min - a.min).find((item) => total >= item.min)?.label ?? "low";
  return {
    variant,
    variant_label: config.variants[variant].label,
    total,
    band: scoreBand,
    shortlist: total >= config.thresholds.shortlist,
    components,
    flags,
    warm_contact: contact
  };
}
