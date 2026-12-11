import { readFileSync } from "node:fs";
import { normalizeText } from "./utils";

/** What a job's function means for you: worth applying to, worth a look, at most monitor, or never. */
export type FunctionRole = "target" | "adjacent" | "monitor" | "ignore";
export const FUNCTION_ROLES: FunctionRole[] = ["target", "adjacent", "monitor", "ignore"];

/** Holds when every condition it has holds. Phrases match anywhere in the normalised title or text. */
export interface MatchCondition {
  title?: string[];
  text?: string[];
  company_types?: string[];
  function_roles?: FunctionRole[];
}

export interface FunctionRule {
  function: string;
  any_of: MatchCondition[];
}

export interface TrackRule {
  track: string;
  any_of: MatchCondition[];
}

/**
 * The vocabulary of one kind of search: which job functions you want, which "tracks" (clusters of
 * role and domain) exist, and how titles signal seniority. Copy a file in searches/ to define yours.
 */
export interface SearchDefinition {
  id: string;
  name: string;
  description?: string;
  /** Words worth noticing in a posting; shown as matched keywords. */
  keywords: string[];
  functions: { rules: FunctionRule[]; fallback: string; roles: Record<string, FunctionRole> };
  tracks: { rules: TrackRule[]; fallback: string };
  seniority: { senior_titles: string[]; junior_titles: string[]; specialist_functions: string[]; specialist_text: string[] };
}

export interface MatchContext {
  title: string;
  text: string;
  companyType: string;
  functionRole?: FunctionRole;
}

function includesAny(haystack: string, needles: string[]) {
  return needles.some((needle) => {
    const normalized = normalizeText(needle);
    return normalized.length > 0 && haystack.includes(normalized);
  });
}

export function conditionHolds(condition: MatchCondition, context: MatchContext) {
  if (condition.title && !includesAny(context.title, condition.title)) return false;
  if (condition.text && !includesAny(context.text, condition.text)) return false;
  if (condition.company_types && !condition.company_types.some((type) => normalizeText(type) === normalizeText(context.companyType))) return false;
  if (condition.function_roles && (!context.functionRole || !condition.function_roles.includes(context.functionRole))) return false;
  return Boolean(condition.title || condition.text || condition.company_types || condition.function_roles);
}

export function detectFunction(search: SearchDefinition, context: MatchContext) {
  const rule = search.functions.rules.find((item) => item.any_of.some((condition) => conditionHolds(condition, context)));
  return rule?.function ?? search.functions.fallback;
}

export function roleOf(search: SearchDefinition, functionName: string): FunctionRole {
  return search.functions.roles[functionName] ?? "ignore";
}

export function detectTrackFrom(search: SearchDefinition, context: MatchContext) {
  const rule = search.tracks.rules.find((item) => item.any_of.some((condition) => conditionHolds(condition, context)));
  return rule?.track ?? search.tracks.fallback;
}

export function validateSearch(value: unknown, path: string): SearchDefinition {
  const search = value as Partial<SearchDefinition>;
  const problems: string[] = [];
  if (!search || typeof search !== "object") throw new Error(`Search definition ${path} must be a JSON object.`);
  if (!search.id || !search.name) problems.push("id and name are required");
  if (!Array.isArray(search.keywords)) problems.push("keywords must be a list");
  if (!search.functions || !Array.isArray(search.functions.rules) || !search.functions.fallback || !search.functions.roles) problems.push("functions needs rules, fallback and roles");
  else {
    const named = new Set([...search.functions.rules.map((rule) => rule.function), search.functions.fallback]);
    for (const name of named) if (!search.functions.roles[name]) problems.push(`functions.roles has no role for "${name}"`);
    for (const [name, role] of Object.entries(search.functions.roles)) if (!FUNCTION_ROLES.includes(role)) problems.push(`functions.roles.${name} must be one of ${FUNCTION_ROLES.join(", ")}`);
  }
  if (!search.tracks || !Array.isArray(search.tracks.rules) || !search.tracks.fallback) problems.push("tracks needs rules and a fallback");
  if (!search.seniority) problems.push("seniority is missing");
  if (problems.length) throw new Error(`Invalid search definition ${path}:\n- ${problems.join("\n- ")}`);
  return search as SearchDefinition;
}

const cache = new Map<string, SearchDefinition>();

/** Loads a search definition; with no path, the bundled searches/climate-strategy.json. */
export function loadSearch(path?: string): SearchDefinition {
  const key = path ?? "default";
  const cached = cache.get(key);
  if (cached) return cached;
  const file = path ?? new URL("../searches/climate-strategy.json", import.meta.url);
  const search = validateSearch(JSON.parse(readFileSync(file, "utf8")), String(file));
  cache.set(key, search);
  return search;
}
