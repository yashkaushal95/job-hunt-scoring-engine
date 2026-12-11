import { readFileSync } from "node:fs";
import { loadSearch, validateSearch } from "./search";
import { JobSearchProfile } from "./types";

const REQUIRED_LISTS: Array<keyof JobSearchProfile> = [
  "known_languages",
  "preferred_locations",
  "acceptable_locations",
  "avoid_locations",
  "target_tracks",
  "preferred_functions",
  "adjacent_functions",
  "excluded_functions",
  "preferred_sectors",
  "excluded_sectors",
  "target_company_types"
];

const REQUIRED_WEIGHTS = [
  "primary_track_bonus",
  "secondary_track_bonus",
  "target_function_bonus",
  "adjacent_function_bonus",
  "preferred_function_bonus",
  "excluded_function_penalty",
  "preferred_sector_bonus",
  "preferred_location_bonus",
  "acceptable_location_bonus",
  "target_company_type_bonus",
  "high_priority_source_bonus",
  "english_friendly_bonus",
  "hard_language_penalty",
  "avoid_location_penalty"
];

/** Throws with every problem found, so a broken profile fails loudly instead of scoring quietly wrong. */
export function validateProfile(value: unknown): JobSearchProfile {
  const problems: string[] = [];
  const profile = value as Partial<JobSearchProfile>;
  if (!profile || typeof profile !== "object") throw new Error("Profile must be a JSON object.");
  for (const key of ["id", "name", "passport_country", "current_location"] as const) {
    if (typeof profile[key] !== "string" || !profile[key]) problems.push(`${key} must be a non-empty string`);
  }
  for (const key of REQUIRED_LISTS) {
    if (!Array.isArray(profile[key])) problems.push(`${String(key)} must be a list`);
  }
  const rules = profile.immigration_rules;
  if (!rules) problems.push("immigration_rules is missing");
  else {
    for (const key of ["no_penalty_countries", "remote_favorable_locations", "avoid_onsite_countries"] as const) {
      if (!Array.isArray(rules[key])) problems.push(`immigration_rules.${key} must be a list`);
    }
    (rules.country_rules ?? []).forEach((rule, index) => {
      if (!rule.name || !Array.isArray(rule.match) || !rule.outcome) problems.push(`immigration_rules.country_rules[${index}] needs name, match and outcome`);
    });
  }
  const weights = profile.scoring_weights as Record<string, unknown> | undefined;
  if (!weights) problems.push("scoring_weights is missing");
  else {
    for (const key of REQUIRED_WEIGHTS) {
      if (typeof weights[key] !== "number") problems.push(`scoring_weights.${key} must be a number`);
    }
  }
  if (problems.length) throw new Error(`Invalid profile:\n- ${problems.join("\n- ")}`);
  return profile as JobSearchProfile;
}

/**
 * Loads a profile and the search definition it names (searches/climate-strategy.json when it names none),
 * and checks that every track the profile targets exists in that search.
 */
export function loadProfile(path: string): JobSearchProfile {
  const profile = validateProfile(JSON.parse(readFileSync(path, "utf8")));
  const search = profile.search_definition ? validateSearch(profile.search_definition, `${path} (search_definition)`) : loadSearch(profile.search);
  const known = new Set([...search.tracks.rules.map((rule) => rule.track), search.tracks.fallback]);
  const unknown = [...profile.target_tracks, ...(profile.primary_tracks ?? [])].filter((track) => !known.has(track));
  if (unknown.length) throw new Error(`Invalid profile ${path}: tracks not in the search "${search.id}": ${unknown.join(", ")}. Known tracks: ${Array.from(known).join(", ")}.`);
  return { ...profile, search_definition: search };
}
