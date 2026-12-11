/** Your own label for a kind of company, for example "Startup", "Consultancy", "VC Fund", "Scaleup" or "Public sector". */
export type CompanyType = string;
export type Priority = "High" | "Medium" | "Low";

/** A track name from the profile's search definition, for example "Climate Strategy / Consulting". */
export type Track = string;

export type ImmigrationIndicator = "Green" | "Amber-Green" | "Amber" | "Amber-Red" | "Red" | "Unknown";
export type LanguageRequirement = "English-friendly" | "Local language required" | "Local language preferred" | "Unknown";

/** A function name from the profile's search definition, for example "target_function" or "pure_engineering". */
export type FunctionCategory = string;

export type SeniorityTag =
  | "internship_low_value"
  | "too_junior"
  | "junior_but_possible"
  | "target_seniority"
  | "senior_but_possible"
  | "too_senior"
  | "executive_level"
  | "deep_specialist";

export type FunctionPreference = "preferred" | "adjacent" | "excluded" | "neutral";
export type LocationPreference = "preferred" | "acceptable" | "avoid" | "other";

export type RecommendedAction = "apply_today" | "review_today" | "monitor" | "ignore" | "network_first";
export type RelevanceTier = "core_relevant" | "adjacent_relevant" | "low_relevance" | "noise";
export type LocationConfidence = "high" | "medium" | "low";
export type OnsiteRequirement = "onsite" | "hybrid" | "remote" | "unknown";

export interface KnownLanguage {
  language: string;
  level: string;
  work_proficiency: boolean;
}

/** One immigration verdict: the indicator shown to the user, the points it adds, and why. */
export interface ImmigrationOutcome {
  indicator: ImmigrationIndicator;
  score: number;
  /** "{passport}" is replaced with the profile's passport country. */
  reason: string;
  flags?: string[];
}

/** A location rule, checked in order. `match` terms are whole words or phrases in the role's location. */
export interface CountryRule {
  name: string;
  match: string[];
  outcome: ImmigrationOutcome;
  /** Used instead of `outcome` when the role is remote. */
  if_remote?: ImmigrationOutcome;
  /** Used instead of `outcome` when the posting has a hard local-language requirement. */
  if_language_risk?: ImmigrationOutcome;
  /** Adds an office_requirement flag (and the office reason) for onsite or hybrid roles. */
  add_office_flag?: boolean;
}

export interface ImmigrationRules {
  no_penalty_countries: string[];
  no_penalty_score?: number;
  remote_from_current_location_allowed: boolean;
  remote_favorable_locations: string[];
  avoid_onsite_countries: string[];
  blocker_phrases?: string[];
  country_rules?: CountryRule[];
}

export interface ScoringWeights {
  primary_track_bonus: number;
  secondary_track_bonus: number;
  target_function_bonus: number;
  adjacent_function_bonus: number;
  preferred_function_bonus: number;
  excluded_function_penalty: number;
  preferred_sector_bonus: number;
  preferred_location_bonus: number;
  acceptable_location_bonus: number;
  target_company_type_bonus: number;
  high_priority_source_bonus: number;
  english_friendly_bonus: number;
  hard_language_penalty: number;
  avoid_location_penalty: number;
  /** Fit score needed for apply today (default 58). */
  apply_today_min?: number;
  /** Fit score a target role needs to reach review when the permit route reads Amber-Red (default 82). */
  amber_red_review_min?: number;
}

export interface JobSearchProfile {
  id: string;
  name: string;
  description: string;
  passport_country: string;
  current_location: string;
  known_languages: KnownLanguage[];
  preferred_locations: string[];
  acceptable_locations: string[];
  avoid_locations: string[];
  target_tracks: Track[];
  /** Tracks that earn the primary bonus; other target tracks earn the secondary bonus. */
  primary_tracks?: Track[];
  preferred_functions: string[];
  adjacent_functions: string[];
  excluded_functions: string[];
  too_junior_titles?: string[];
  too_senior_titles?: string[];
  preferred_sectors: string[];
  excluded_sectors: string[];
  target_company_types: CompanyType[];
  /** Phrases that suggest the employer screens on institute pedigree; matched postings get a risk flag. */
  pedigree_signals?: string[];
  immigration_rules: ImmigrationRules;
  scoring_weights: ScoringWeights;
  /** Second-choice sectors for the opportunity score; first choice is preferred_sectors. */
  secondary_sectors?: string[];
  /** Countries or regions you may move to later; foreign employers headquartered there score higher on the bridge component. */
  move_later_to?: string[];
  pay?: PayPolicy;
  permits?: PermitRule[];
  outreach?: OutreachIdentity;
  /** Path to a search definition (searches/*.json). Defaults to searches/climate-strategy.json. */
  search?: string;
  /** Filled in by loadProfile from `search`; you can also put a whole definition here. */
  search_definition?: import("./search").SearchDefinition;
  /** Your years of relevant experience. Postings' stated years are read against it. */
  experience?: ExperienceSettings;
  /** Company stages you prefer or rule out, as written in your sources (for example "series a", "public"). */
  preferred_stages?: string[];
  avoid_stages?: string[];
  /** Company types you rule out, as written in your sources. */
  avoid_company_types?: string[];
  /** Path to an opportunity-score config; defaults to config/opportunity.json. */
  opportunity_config?: string;
}

export interface ExperienceSettings {
  years: number;
  /** A role asking up to this many years more than you have is a stretch; beyond it, too senior. Default 2. */
  stretch_up_years?: number;
  /** A role whose upper limit sits this many years below yours is junior but possible. Default 2. */
  junior_gap_years?: number;
  /** ...and this many years below yours is too junior. Default 4. */
  too_junior_gap_years?: number;
}

/** Your own pay lines, set before the first call. Walk-away is the least you would accept; target is what you ask for. */
export interface PayPolicy {
  currency: string;
  period: Period;
  walk_away: number;
  target: number;
  note?: string;
}

/** A work-permit route for roles outside your home market. Floors change, so record where and when you checked. */
export interface PermitRule {
  name: string;
  /** Whole words or phrases in the role's location. */
  match: string[];
  route: string;
  salary_floor?: number;
  currency?: string;
  period?: Period;
  /** The employer must be on a sponsor list for this route. */
  sponsor_list_required?: boolean;
  sponsor_list_url?: string;
  source_url?: string;
  /** YYYY-MM-DD. Missing or older than a year means the floor needs checking. */
  verified_on?: string;
  note?: string;
}

/** What outreach templates say about you. */
export interface OutreachIdentity {
  first_name: string;
  full_name?: string;
  /** Two or three lines a contact can forward as they are. */
  blurb: string;
  /** One specific, checkable result you can point to. */
  proof_point: string;
}

/** The employer behind a posting, as far as scoring needs it. */
export interface Source {
  id: string;
  name: string;
  company_type: CompanyType;
  sector: string;
  region?: string;
  priority: Priority;
  keywords: string[];
  /** Country of the company's headquarters, when a source states it. Used by the global-employer variant. */
  hq_country?: string;
  /** How the company employs people in your home market. */
  hiring_setup?: HiringSetup;
  /** "global" when the role works with headquarters or across countries. */
  scope?: "global" | "local";
  /** Company stage in your own words, for example "seed", "series b", "growth", "public", "nonprofit". */
  stage?: string;
}

export type HiringSetup = "local_entity" | "employer_of_record" | "contractor" | "unknown";
export type Period = "year" | "month";

/** Pay as a posting states it. Leave it out when the posting says nothing about pay. */
export interface Salary {
  min?: number;
  max?: number;
  currency: string;
  period: Period;
}

export interface NormalizedJob {
  id?: string;
  company_name: string;
  role_title: string;
  location: string;
  job_url?: string;
  apply_url?: string;
  description: string;
  clean_description_text?: string;
  department?: string;
  posted_at?: string;
  source_id: string;
  salary?: Salary;
}

export interface ScoreOptions {
  /** Reference date for freshness and staleness. Defaults to the current date. */
  now?: Date;
}

export interface ScoreResult {
  role_fit_score: number;
  sector_fit_score: number;
  strategic_fit_score: number;
  timing_score: number;
  immigration_score: number;
  posting_quality_score: number;
  networkability_score: number;
  total_score: number;
  score_reason: string;
  risk_flags: string[];
  track: Track;
  seniority?: string;
  seniority_tag?: SeniorityTag;
  function_category?: FunctionCategory;
  language_requirement?: LanguageRequirement;
  required_languages?: string[];
  language_risk?: boolean;
  language_reason?: string;
  visa_indicator: ImmigrationIndicator;
  immigration_indicator?: ImmigrationIndicator;
  immigration_reason?: string;
  immigration_risk_flags?: string[];
  recommended_action?: RecommendedAction;
  relevance_tier?: RelevanceTier;
  relevance_reason?: string;
  relevance_risk_flags?: string[];
  canonical_location?: string;
  location_country?: string;
  location_confidence?: LocationConfidence;
  location_reason?: string;
  onsite_requirement?: OnsiteRequirement;
  onsite_reason?: string;
  why_ranked?: string;
  /** What the search definition makes of the job's function: target, adjacent, monitor or ignore. */
  function_role?: import("./search").FunctionRole;
  /** How the role's function sits against the profile's function lists. */
  function_preference?: FunctionPreference;
  /** How the role's location sits against the profile's location lists. */
  location_preference?: LocationPreference;
  /** Profile sectors found in the posting or the company's sector. */
  sector_matches?: string[];
  /** A remote role the profile can do from home. */
  remote_from_home?: boolean;
  main_positive_factors?: string[];
  main_risk_factors?: string[];
  keywords_matched: string[];
}
