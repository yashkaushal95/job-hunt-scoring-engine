import { bestContact, Contact, Relation } from "./contacts";
import { RubricConfig, RubricCriterion, RubricResult, scoreRecord } from "./rubric";
import { JobSearchProfile } from "./types";
import { daysAgo } from "./utils";

/** Profile lists a watch-list criterion can borrow its phrases from. */
export const PROFILE_LISTS = ["preferred_sectors", "secondary_sectors", "excluded_sectors", "preferred_locations", "acceptable_locations", "preferred_functions", "adjacent_functions", "preferred_stages", "avoid_stages"] as const;
export type ProfileList = (typeof PROFILE_LISTS)[number];

export interface WatchCriterion extends Omit<RubricCriterion, "any"> {
  any?: string[];
  /** Adds the phrases in these profile lists, so one rubric works for any search. */
  any_from_profile?: ProfileList[];
}

export interface WatchRubric extends Omit<RubricConfig, "criteria"> {
  criteria: WatchCriterion[];
}

export interface WatchResult {
  result: RubricResult;
  contact?: Contact;
}

/** Fills each criterion's phrases from the profile lists it names. */
export function rubricForProfile(rubric: WatchRubric, profile: JobSearchProfile): RubricConfig {
  const lists = profile as unknown as Record<string, string[] | undefined>;
  const criteria = rubric.criteria.map((criterion): RubricCriterion => {
    const borrowed = (criterion.any_from_profile ?? []).flatMap((key) => {
      if (!(PROFILE_LISTS as readonly string[]).includes(key)) throw new Error(`Watch criterion ${criterion.id}: any_from_profile must name one of ${PROFILE_LISTS.join(", ")}`);
      return lists[key] ?? [];
    });
    const { any_from_profile: _unused, ...rest } = criterion;
    return { ...rest, any: [...(criterion.any ?? []), ...borrowed] };
  });
  return { ...rubric, criteria };
}

/**
 * Scores funded companies that have not posted a role you want yet. Adds two fields before scoring:
 * days since the round closed, and your strongest relation at the company.
 */
export function scoreWatchList(companies: Array<Record<string, unknown>>, rubric: WatchRubric, profile: JobSearchProfile, contacts: Contact[], priority: Relation[], now: Date): WatchResult[] {
  const resolved = rubricForProfile(rubric, profile);
  const weights = Object.fromEntries(priority.map((relation, index) => [relation, priority.length - index]));
  const order = { advance: 0, review: 1, pass: 2 } as const;
  return companies
    .map((company) => {
      const contact = bestContact(String(company.name ?? ""), contacts, weights);
      const record = {
        ...company,
        days_since_funding: company.funded_on ? daysAgo(String(company.funded_on), now) : undefined,
        warm_path: contact ? contact.relation.replaceAll("_", " ") : ""
      };
      return { result: scoreRecord(record, resolved), contact };
    })
    .sort((a, b) => order[a.result.action] - order[b.result.action] || b.result.total - a.result.total);
}
