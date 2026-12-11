import { detectFunction, detectTrackFrom, FunctionRole, loadSearch, roleOf, SearchDefinition } from "./search";
import { normalizeJobDescription } from "./description";
import {
  CountryRule,
  FunctionCategory,
  FunctionPreference,
  ImmigrationIndicator,
  ImmigrationOutcome,
  JobSearchProfile,
  LanguageRequirement,
  LocationConfidence,
  LocationPreference,
  NormalizedJob,
  OnsiteRequirement,
  RecommendedAction,
  RelevanceTier,
  ScoreOptions,
  ScoreResult,
  SeniorityTag,
  Source,
  Track
} from "./types";
import { daysAgo, normalizeText } from "./utils";

const hardLocalLanguages = [
  "German",
  "French",
  "Dutch",
  "Polish",
  "Spanish",
  "Portuguese",
  "Italian",
  "Arabic",
  "Danish",
  "Swedish",
  "Norwegian",
  "Finnish",
  "Indonesian",
  "Bahasa"
];
const defaultWorkLanguages = new Set(["English"]);
const softLanguageSignals = ["ideal", "ideally", "preferred", "preferably", "plus", "nice to have", "advantageous", "beneficial", "would be a plus", "big plus"];
const localLanguageRequirements = [
  {
    language: "German",
    phrases: [
      "sprachkenntnisse",
      "sehr gutes deutsch",
      "gutes deutsch",
      "fliessend deutsch",
      "fließend deutsch",
      "verhandlungssicheres deutsch",
      "deutschkenntnisse",
      "deutschkenntnisse in wort und schrift",
      "deutsch und englisch",
      "deutsch und englischkenntnisse",
      "deutsch und englischkenntnisse",
      "sehr gute deutsch und englischkenntnisse",
      "sehr gute deutschkenntnisse",
      "deutsch erforderlich",
      "deutsch vorausgesetzt",
      "c1 deutsch",
      "deutsch auf muttersprachenniveau"
    ]
  },
  {
    language: "French",
    phrases: ["francais courant", "français courant", "maitrise du francais", "maîtrise du français", "francais obligatoire", "français obligatoire", "francais et anglais", "français et anglais"]
  },
  {
    language: "Dutch",
    phrases: ["vloeiend nederlands", "nederlands vereist", "nederlands en engels"]
  },
  {
    language: "Polish",
    phrases: ["jezyk polski", "język polski", "biegly polski", "biegły polski", "polish and english required"]
  },
  {
    language: "Spanish",
    phrases: ["espanol fluido", "español fluido", "dominio del espanol", "dominio del español", "espanol e ingles", "español e inglés"]
  },
  {
    language: "Portuguese",
    phrases: ["portugues fluente", "português fluente", "portugues e ingles", "português e inglês"]
  },
  {
    language: "Italian",
    phrases: ["italiano fluente", "italiano e inglese"]
  }
];
const germanContextSignals = [
  "unser",
  "deine",
  "deinen",
  "deutschland",
  "energieunternehmen",
  "solaranlage",
  "wachstumsstark",
  "kenntnisse",
  "aufgaben",
  "profil",
  "bewirb",
  "arbeitsumfeld"
];

function includesAny(haystack: string, needles: string[]) {
  return needles.some((needle) => haystack.includes(normalizeText(needle)));
}

function matches(haystack: string, needles: string[]) {
  return needles.filter((needle) => haystack.includes(normalizeText(needle)));
}

/** Whole-word or whole-phrase match, so short terms like "us" or "de" don't match inside other words. */
function hasTerm(haystack: string, terms: string[]) {
  const padded = ` ${haystack} `;
  return terms.some((term) => {
    const normalized = normalizeText(term);
    return normalized.length > 0 && padded.includes(` ${normalized} `);
  });
}

const DEFAULT_TOO_JUNIOR_TITLES = ["intern", "internship", "working student", "graduate trainee"];
const DEFAULT_TOO_SENIOR_TITLES = ["chief", "vp", "vice president", "director", "head of", "partner", "principal"];
const DEFAULT_BLOCKER_PHRASES = [
  "visa sponsorship not available",
  "cannot sponsor",
  "no sponsorship",
  "must have existing work authorization",
  "existing work authorisation",
  "citizenship required",
  "security clearance"
];

function searchFor(profile: JobSearchProfile): SearchDefinition {
  return profile.search_definition ?? loadSearch(profile.search);
}

function profileKeywords(profile: JobSearchProfile) {
  return Array.from(
    new Set([
      ...searchFor(profile).keywords,
      ...profile.preferred_functions,
      ...profile.adjacent_functions,
      ...profile.preferred_sectors,
      ...profile.target_tracks,
      ...profile.target_company_types
    ])
  );
}

function profileWorkLanguages(profile: JobSearchProfile) {
  const languages = profile.known_languages
    .filter((language) => language.work_proficiency)
    .map((language) => language.language);
  return new Set(languages.length ? languages : Array.from(defaultWorkLanguages));
}

function profileListMatches(text: string, values: string[]) {
  return values.filter((value) => text.includes(normalizeText(value)));
}

function profileFunctionPreference(title: string, body: string, profile: JobSearchProfile): FunctionPreference {
  const text = `${title} ${body}`;
  const excludedTitleMatches = profileListMatches(title, profile.excluded_functions);
  const bodyOnlyExcludedMatches = profileListMatches(body, profile.excluded_sectors);
  if (excludedTitleMatches.length || bodyOnlyExcludedMatches.length) return "excluded";
  if (profileListMatches(text, profile.preferred_functions).length) return "preferred";
  if (profileListMatches(text, profile.adjacent_functions).length) return "adjacent";
  return "neutral";
}

function isProfileTargetTrack(track: Track, profile: JobSearchProfile) {
  return profile.target_tracks.includes(track);
}

function profileSectorMatches(body: string, source: Source, profile: JobSearchProfile) {
  const text = `${body} ${normalizeText(source.sector)}`;
  return profileListMatches(text, profile.preferred_sectors);
}

function profileLocationPreference(location: { canonical_location: string; location_country: string }, onsite: { onsite_requirement: OnsiteRequirement }, profile: JobSearchProfile) {
  const text = normalizeText(`${location.canonical_location} ${location.location_country}`);
  const preferred = profileListMatches(text, profile.preferred_locations);
  const acceptable = profileListMatches(text, profile.acceptable_locations);
  const avoid = profileListMatches(text, profile.avoid_locations);
  const country = normalizeText(location.location_country);
  const avoidOnsite = onsite.onsite_requirement !== "remote" && onsite.onsite_requirement !== "unknown" && listHasCountry(profile.immigration_rules.avoid_onsite_countries, country);
  return { preferred, acceptable, avoid, avoidOnsite };
}

function listHasCountry(values: string[], country: string) {
  return values.some((value) => {
    const normalized = normalizeText(value);
    return normalized === country || normalized.includes(country) || country.includes(normalized);
  });
}

function isRemoteFromProfileLocation(location: { canonical_location: string; location_country: string }, onsite: { onsite_requirement: OnsiteRequirement }, profile: JobSearchProfile) {
  if (!profile.immigration_rules.remote_from_current_location_allowed) return false;
  if (onsite.onsite_requirement !== "remote" && location.location_country !== "Remote") return false;
  const country = normalizeText(location.location_country);
  const namedCountry = country && !["remote", "unknown", "europe"].includes(country);
  const homeOrFavorable = [...profile.immigration_rules.no_penalty_countries, ...profile.immigration_rules.remote_favorable_locations];
  if (namedCountry && !listHasCountry(homeOrFavorable, country)) return false;
  const text = normalizeText(`${location.canonical_location} ${location.location_country}`);
  return profile.immigration_rules.remote_favorable_locations.some((item) => text.includes(normalizeText(item))) || text.includes("remote");
}

function hasPedigreeSignal(body: string, profile: JobSearchProfile) {
  const signals = profile.pedigree_signals ?? [];
  return signals.length > 0 && includesAny(body, signals);
}

function normalizeLanguageText(value: string) {
  return value
    .toLowerCase()
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function compactWhitespace(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

interface YearRange {
  min: number;
  max: number;
}

/** Ranges of years a posting asks for: "3-5 years", "3 to 5 years", "5+ years", "4 years". */
export function yearRanges(rawText: string): YearRange[] {
  const text = rawText.toLowerCase();
  const ranges: YearRange[] = [];
  const pattern = /(\d{1,2})\s*(?:-|–|to)\s*(\d{1,2})\s*\+?\s*(?:years|yrs)|(\d{1,2})\s*(\+)?\s*(?:years|yrs)/g;
  for (const match of text.matchAll(pattern)) {
    if (match[1] !== undefined) ranges.push({ min: Number(match[1]), max: Number(match[2]) });
    else ranges.push({ min: Number(match[3]), max: match[4] ? Infinity : Number(match[3]) });
  }
  return ranges.filter((range) => Number.isFinite(range.min) && range.min <= 40);
}

function seniorityFromBands(maxYears: number): { seniority: string; seniority_tag: SeniorityTag } {
  if (maxYears <= 1) return { seniority: "Too junior", seniority_tag: "too_junior" };
  if (maxYears <= 2) return { seniority: "Junior but possible", seniority_tag: "junior_but_possible" };
  if (maxYears <= 6) return { seniority: "Target seniority", seniority_tag: "target_seniority" };
  if (maxYears <= 8) return { seniority: "Senior but possible", seniority_tag: "senior_but_possible" };
  return { seniority: "Too senior", seniority_tag: "too_senior" };
}

/** Reads the posting's years against yours: a role asking for more is a stretch, then too senior; one capped well below you is junior. */
function seniorityFromExperience(range: YearRange, profile: JobSearchProfile): { seniority: string; seniority_tag: SeniorityTag } {
  const experience = profile.experience!;
  const years = experience.years;
  const asked = Number.isFinite(range.max) ? `${range.min} to ${range.max} years` : `${range.min}+ years`;
  if (range.min > years + (experience.stretch_up_years ?? 2)) return { seniority: `Too senior (asks ${asked}; you have ${years})`, seniority_tag: "too_senior" };
  if (range.min > years) return { seniority: `A stretch (asks ${asked}; you have ${years})`, seniority_tag: "senior_but_possible" };
  if (range.max < years - (experience.too_junior_gap_years ?? 4)) return { seniority: `Too junior (asks ${asked}; you have ${years})`, seniority_tag: "too_junior" };
  if (range.max < years - (experience.junior_gap_years ?? 2)) return { seniority: `Junior but possible (asks ${asked}; you have ${years})`, seniority_tag: "junior_but_possible" };
  return { seniority: `Target seniority (asks ${asked}; you have ${years})`, seniority_tag: "target_seniority" };
}

function detectSeniority(title: string, text: string, rawText: string, functionCategory: FunctionCategory, profile: JobSearchProfile, search: SearchDefinition): { seniority?: string; seniority_tag: SeniorityTag } {
  if (hasTerm(title, profile.too_junior_titles ?? DEFAULT_TOO_JUNIOR_TITLES)) return { seniority: "Internship", seniority_tag: "internship_low_value" };
  if (hasTerm(title, profile.too_senior_titles ?? DEFAULT_TOO_SENIOR_TITLES)) return { seniority: "Executive/senior", seniority_tag: "executive_level" };
  if (search.seniority.specialist_functions.includes(functionCategory) && includesAny(text, search.seniority.specialist_text)) return { seniority: "Deep specialist", seniority_tag: "deep_specialist" };
  const ranges = yearRanges(rawText);
  if (ranges.length) {
    if (profile.experience) {
      const main = ranges.reduce((best, range) => (range.min > best.min ? range : best));
      return seniorityFromExperience(main, profile);
    }
    // Without your years in the profile, the original fixed bands apply, read from the largest number stated.
    return seniorityFromBands(Math.max(...ranges.map((range) => (Number.isFinite(range.max) ? range.max : range.min))));
  }
  if (includesAny(title, search.seniority.senior_titles)) return { seniority: "Senior but possible", seniority_tag: "senior_but_possible" };
  if (includesAny(title, search.seniority.junior_titles)) return { seniority: "Junior but possible", seniority_tag: "junior_but_possible" };
  return { seniority: undefined, seniority_tag: "target_seniority" };
}

function detectLanguage(rawText: string, context: { title: string; location: string; company: string }, profile: JobSearchProfile): {
  language_requirement: LanguageRequirement;
  required_languages: string[];
  language_risk: boolean;
  language_reason: string;
} {
  const required = new Set<string>();
  const preferred = new Set<string>();
  const userLanguages = profileWorkLanguages(profile);
  const snippets = languageSnippets(rawText);
  const languageText = normalizeLanguageText(rawText);
  let requiredMatch = "";
  let preferredMatch = "";

  for (const entry of localLanguageRequirements) {
    const hardSnippet = snippets.find((snippet) => entry.phrases.some((phrase) => snippet.normalized.includes(normalizeLanguageText(phrase))));
    if (hardSnippet && !isSoftLanguageSnippet(hardSnippet.normalized)) {
      required.add(entry.language);
      languagesInSnippet(hardSnippet.raw).forEach((item) => required.add(item));
      requiredMatch ||= hardSnippet.raw;
    }
  }

  for (const language of hardLocalLanguages) {
    const lang = normalizeLanguageText(language);
    const requiredPatterns = [
      `fluency in ${lang} and english mandatory`,
      `fluency in english and ${lang} mandatory`,
      `fluency in ${lang} and english`,
      `fluency in english and ${lang}`,
      `fluent in both ${lang} and english`,
      `fluent in both english and ${lang}`,
      `fully fluent in ${lang}`,
      `fluent in ${lang} and english`,
      `fluent in english and ${lang}`,
      `fluent in ${lang}`,
      `proficient in both ${lang} and english`,
      `proficient in both english and ${lang}`,
      `bilingual in ${lang} and english`,
      `bilingual in english and ${lang}`,
      `native equivalent level of proficiency in ${lang}`,
      `${lang} native or business level`,
      `${lang} business level`,
      `${lang} and english mandatory`,
      `english and ${lang} mandatory`,
      `${lang} and english required`,
      `english and ${lang} required`,
      `advanced c1 proficiency in both ${lang} and english`,
      `advanced c1 proficiency in both english and ${lang}`,
      `advanced language skills in ${lang} and english required`,
      `advanced ${lang}`,
      `c1 ${lang}`,
      `c2 ${lang}`,
      `${lang} required`,
      `${lang} mandatory`,
      `must speak ${lang}`,
      `${lang} language required`
    ];
    const preferredPatterns = [`${lang} preferred`, `${lang} is a plus`, `knowledge of ${lang}`, `nice to have ${lang}`, `${lang} beneficial`, `${lang} advantageous`, `ideally ${lang}`, `ideally also fluent in ${lang}`];
    const hardSnippet = snippets.find((snippet) => matchesRequiredLanguageSnippet(snippet.normalized, lang, requiredPatterns));
    const softSnippet = snippets.find((snippet) => preferredPatterns.some((pattern) => snippet.normalized.includes(pattern)) || (hardSnippet && snippet.raw === hardSnippet.raw && isSoftLanguageSnippet(snippet.normalized)));

    if (hardSnippet && !isSoftLanguageSnippet(hardSnippet.normalized)) {
      required.add(language);
      languagesInSnippet(hardSnippet.raw).forEach((item) => required.add(item));
      requiredMatch ||= hardSnippet.raw;
    } else if (softSnippet) {
      preferred.add(language);
      preferredMatch ||= softSnippet.raw;
    }
  }
  const localLanguageSnippet = snippets.find((snippet) => snippet.normalized.includes("local language required"));
  if (localLanguageSnippet) {
    required.add("Local language");
    requiredMatch ||= localLanguageSnippet.raw;
  }

  if (required.size) {
    const requiredLanguages = Array.from(required);
    const riskyLanguages = requiredLanguages.filter((language) => !userLanguages.has(language));
    const primaryRiskLanguage = riskyLanguages[0] ?? requiredLanguages[0];
    return {
      language_requirement: "Local language required",
      required_languages: requiredLanguages,
      language_risk: riskyLanguages.length > 0,
      language_reason: `Detected mandatory ${primaryRiskLanguage} requirement: '${requiredMatch || requiredLanguages.join(", ")}'.`
    };
  }
  if (preferred.size) {
    const preferredLanguages = Array.from(preferred);
    return {
      language_requirement: "Local language preferred",
      required_languages: preferredLanguages,
      language_risk: false,
      language_reason: `Local language preferred but not clearly required: ${preferredLanguages.join(", ")}.`
    };
  }
  const likelyGermanContext = isLikelyGermanContext(languageText, context);
  if (likelyGermanContext && !hasExplicitEnglishFriendlySignal(languageText)) {
    return {
      language_requirement: "Local language required",
      required_languages: ["German"],
      language_risk: true,
      language_reason: `Likely local-language context detected: ${likelyGermanContext}.`
    };
  }
  if (languageText.includes("english")) {
    return {
      language_requirement: "English-friendly",
      required_languages: ["English"],
      language_risk: false,
      language_reason: "English-language signal detected and no hard local-language requirement found."
    };
  }
  return {
    language_requirement: "Unknown",
    required_languages: [],
    language_risk: false,
    language_reason: "No explicit language requirement detected."
  };
}

function languageSnippets(rawText: string) {
  return rawText
    .split(/\n+|(?<=[.!?])\s+/)
    .map((raw) => raw.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .map((raw) => ({ raw, normalized: normalizeLanguageText(raw) }));
}

function matchesRequiredLanguageSnippet(snippet: string, lang: string, patterns: string[]) {
  if (patterns.some((pattern) => snippet.includes(pattern))) return true;
  return (
    snippet.includes(lang) &&
    snippet.includes("english") &&
    (snippet.includes("mandatory") ||
      snippet.includes("required") ||
      snippet.includes("essential") ||
      snippet.includes("c1") ||
      snippet.includes("c2") ||
      snippet.includes("advanced") ||
      snippet.includes("native or business level") ||
      snippet.includes("business level") ||
      snippet.includes("proficient in both") ||
      snippet.includes("fluency in both") ||
      snippet.includes("fluent in both"))
  );
}

function isSoftLanguageSnippet(snippet: string) {
  return softLanguageSignals.some((signal) => snippet.includes(normalizeLanguageText(signal)));
}

function languagesInSnippet(rawSnippet: string) {
  const normalized = normalizeLanguageText(rawSnippet);
  const languages = ["English", ...hardLocalLanguages];
  return languages.filter((language) => normalized.includes(normalizeLanguageText(language)));
}

function hasExplicitEnglishFriendlySignal(text: string) {
  return (
    text.includes("english friendly") ||
    text.includes("english speaking") ||
    text.includes("business english") ||
    text.includes("english required") ||
    text.includes("fluent english") ||
    text.includes("english is our working language")
  );
}

function isLikelyGermanContext(text: string, context: { title: string; location: string; company: string }) {
  const location = normalizeLanguageText(context.location);
  const title = normalizeLanguageText(context.title);
  const company = normalizeLanguageText(context.company);
  const germanLocation = ["berlin", "germany", "deutschland", "munich", "hamburg", "dusseldorf", "koln", "cologne"].some((item) => location.includes(item));
  const germanRole = title.includes("w m d") || company.includes("enpal") || company.includes("1komma5");
  const signalCount = germanContextSignals.filter((signal) => text.includes(normalizeLanguageText(signal))).length;
  if ((germanLocation || germanRole) && signalCount >= 4) {
    return `${context.location || context.company} posting appears mostly German (${signalCount} German-language signals)`;
  }
  return "";
}

function detectCanonicalLocation(locationText: string, cleanedDescription: string): {
  canonical_location: string;
  location_country: string;
  location_confidence: LocationConfidence;
  location_reason: string;
} {
  const structured = compactWhitespace(locationText);
  if (structured && !["unspecified", "unknown", "global"].includes(normalizeText(structured))) {
    return {
      canonical_location: structured,
      location_country: countryFromLocation(structured),
      location_confidence: "high",
      location_reason: "Using structured ATS location field."
    };
  }
  const explicit = explicitRoleLocation(cleanedDescription);
  if (explicit) {
    return {
      canonical_location: explicit,
      location_country: countryFromLocation(explicit),
      location_confidence: "medium",
      location_reason: `Detected explicit role location phrase: ${explicit}.`
    };
  }
  return {
    canonical_location: structured || "Unknown",
    location_country: countryFromLocation(structured),
    location_confidence: "low",
    location_reason: "No structured or explicit role location found."
  };
}

function explicitRoleLocation(text: string) {
  const patterns = [
    /this role is based in\s+([A-Z][A-Za-z .-]+?)(?:[.,\n]|$)/i,
    /location:\s+([A-Z][A-Za-z .-]+?)(?:[.,\n]|$)/i,
    /based in\s+([A-Z][A-Za-z .-]+?)(?:[.,\n]|$)/i
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    const location = compactWhitespace(match?.[1] ?? "");
    if (location) return location;
  }
  return "";
}

function countryFromLocation(value: string) {
  const loc = normalizeText(value);
  if (hasTerm(loc, ["san francisco", "new york", "denver", "california", "united states", "usa", "us"])) return "US";
  if (hasTerm(loc, ["india", "delhi", "gurugram", "mumbai", "bangalore", "bengaluru", "hyderabad"])) return "India";
  if (hasTerm(loc, ["london", "united kingdom", "uk", "england", "scotland"])) return "UK";
  if (hasTerm(loc, ["germany", "berlin", "hamburg", "dusseldorf", "munich", "deutschland"])) return "Germany";
  if (hasTerm(loc, ["france", "paris"])) return "France";
  if (hasTerm(loc, ["netherlands", "amsterdam"])) return "Netherlands";
  if (hasTerm(loc, ["uae", "dubai", "abu dhabi"])) return "UAE";
  if (hasTerm(loc, ["saudi", "riyadh"])) return "Saudi Arabia";
  if (hasTerm(loc, ["jakarta", "indonesia"])) return "Indonesia";
  if (hasTerm(loc, ["denmark", "copenhagen"])) return "Denmark";
  if (hasTerm(loc, ["spain", "madrid"])) return "Spain";
  if (hasTerm(loc, ["poland", "warsaw"])) return "Poland";
  if (hasTerm(loc, ["remote"])) return "Remote";
  if (hasTerm(loc, ["europe", "eu"])) return "Europe";
  return "Unknown";
}

function detectOnsiteRequirement(locationText: string, cleanedDescription: string): { onsite_requirement: OnsiteRequirement; onsite_reason: string } {
  const text = normalizeLanguageText(`${locationText} ${cleanedDescription}`);
  if (text.includes("must be willing to work from an office 4 days per week") || text.includes("office 4 days per week")) {
    return { onsite_requirement: "onsite", onsite_reason: "Posting says the role requires working from an office 4 days per week." };
  }
  if (text.includes("onsite") || text.includes("on site") || text.includes("office based")) {
    return { onsite_requirement: "onsite", onsite_reason: "Onsite office requirement detected." };
  }
  if (text.includes("hybrid")) return { onsite_requirement: "hybrid", onsite_reason: "Hybrid work signal detected." };
  if (text.includes("remote")) return { onsite_requirement: "remote", onsite_reason: "Remote work signal detected." };
  return { onsite_requirement: "unknown", onsite_reason: "No explicit onsite or remote requirement detected." };
}

function fillReason(template: string, profile: JobSearchProfile) {
  return template.replaceAll("{passport}", profile.passport_country);
}

function ruleForLocation(loc: string, profile: JobSearchProfile): CountryRule | undefined {
  return (profile.immigration_rules.country_rules ?? []).find((rule) => hasTerm(loc, rule.match));
}

function detectImmigration(
  location: { canonical_location: string; location_country: string },
  onsite: { onsite_requirement: OnsiteRequirement; onsite_reason: string },
  text: string,
  languageRisk: boolean,
  profile: JobSearchProfile
): {
  immigration_indicator: ImmigrationIndicator;
  immigration_reason: string;
  immigration_risk_flags: string[];
  immigration_score: number;
} {
  const rules = profile.immigration_rules;
  const loc = normalizeText(`${location.canonical_location} ${location.location_country}`);
  if (includesAny(text, rules.blocker_phrases ?? DEFAULT_BLOCKER_PHRASES)) {
    return {
      immigration_indicator: "Red",
      immigration_reason: "Work authorization, sponsorship, citizenship, or clearance blocker mentioned.",
      immigration_risk_flags: ["work_authorization_blocker"],
      immigration_score: -25
    };
  }
  const country = normalizeText(location.location_country);
  const inOffice = onsite.onsite_requirement === "onsite" || onsite.onsite_requirement === "hybrid";
  const officeText = inOffice ? ` ${onsite.onsite_reason}` : "";
  if (isRemoteFromProfileLocation(location, onsite, profile)) {
    return {
      immigration_indicator: "Amber-Green",
      immigration_reason: `Remote role appears compatible with ${profile.current_location}. Confirm legal employment setup before applying.`,
      immigration_risk_flags: ["remote_employment_setup_to_confirm"],
      immigration_score: 6
    };
  }
  if (listHasCountry(rules.no_penalty_countries, country)) {
    return {
      immigration_indicator: "Green",
      immigration_reason: `${location.location_country} role. No immigration barrier for a ${profile.passport_country} passport holder under this profile.`,
      immigration_risk_flags: [],
      immigration_score: rules.no_penalty_score ?? 8
    };
  }
  const rule = ruleForLocation(loc, profile);
  if (inOffice && listHasCountry(rules.avoid_onsite_countries, country)) {
    return {
      immigration_indicator: rule?.outcome.indicator === "Red" ? "Red" : "Amber-Red",
      immigration_reason: `${location.location_country} ${onsite.onsite_requirement} role is outside this profile's location strategy.${officeText}`,
      immigration_risk_flags: ["profile_avoid_onsite_location", "office_requirement"],
      immigration_score: profile.scoring_weights.avoid_location_penalty
    };
  }
  if (rule) {
    const outcome: ImmigrationOutcome =
      (languageRisk && rule.if_language_risk) || (onsite.onsite_requirement === "remote" && rule.if_remote) || rule.outcome;
    const flags = [...(outcome.flags ?? [])];
    if (rule.add_office_flag && inOffice) flags.push("office_requirement");
    return {
      immigration_indicator: outcome.indicator,
      immigration_reason: `${fillReason(outcome.reason, profile)}${rule.add_office_flag ? officeText : ""}`,
      immigration_risk_flags: flags,
      immigration_score: outcome.score
    };
  }
  return {
    immigration_indicator: "Unknown",
    immigration_reason: "Immigration feasibility is unclear from the location and posting.",
    immigration_risk_flags: ["immigration_unknown"],
    immigration_score: 0
  };
}

function actionFromSignals(args: {
  track: Track;
  fallbackTrack: string;
  functionRole: FunctionRole;
  seniorityTag: SeniorityTag;
  languageRisk: boolean;
  immigration: ImmigrationIndicator;
  relevanceTier: RelevanceTier;
  functionPreference: FunctionPreference;
  total: number;
  applyTodayMin: number;
  amberRedReviewMin: number;
}): RecommendedAction {
  const { track, fallbackTrack, functionRole, seniorityTag, languageRisk, immigration, relevanceTier, functionPreference, total } = args;
  if (functionPreference === "excluded") return "ignore";
  if (functionRole === "ignore") return "ignore";
  if (relevanceTier === "noise") return languageRisk ? "monitor" : "ignore";
  if (relevanceTier === "low_relevance") return "monitor";
  if (seniorityTag === "internship_low_value") return "ignore";
  if (languageRisk) return "monitor";
  if (functionRole === "monitor") return "monitor";
  if (seniorityTag === "executive_level" || seniorityTag === "too_senior" || seniorityTag === "deep_specialist" || seniorityTag === "too_junior") return "monitor";
  if (immigration === "Red") return "monitor";
  if (immigration === "Amber-Red") return total >= args.amberRedReviewMin && functionRole === "target" ? "review_today" : "monitor";
  if (track === fallbackTrack) return functionRole === "target" ? "review_today" : "monitor";
  if (functionRole === "adjacent" || seniorityTag === "senior_but_possible") return "review_today";
  return total >= args.applyTodayMin ? "apply_today" : "review_today";
}

function classifyRelevance(args: {
  track: Track;
  fallbackTrack: string;
  functionCategory: FunctionCategory;
  functionRole: FunctionRole;
  seniorityTag: SeniorityTag;
  languageRisk: boolean;
  languageRequirement: LanguageRequirement;
  immigration: ImmigrationIndicator;
  locationCountry: string;
  onsiteRequirement: OnsiteRequirement;
  trackIsProfileTarget: boolean;
  functionPreference: FunctionPreference;
}): { relevance_tier: RelevanceTier; relevance_reason: string; relevance_risk_flags: string[] } {
  const flags = new Set<string>();
  const outcome = (relevance_tier: RelevanceTier, relevance_reason: string) => ({ relevance_tier, relevance_reason, relevance_risk_flags: Array.from(flags) });
  const name = args.functionCategory.replaceAll("_", " ");

  if (args.languageRisk) {
    flags.add("hard_local_language_requirement");
    return outcome("noise", "Hard local-language requirement blocks this role for the default queue.");
  }
  if (args.functionPreference === "excluded") {
    flags.add("profile_excluded_function");
    return outcome("noise", "Function is excluded by this profile.");
  }
  if (args.functionRole === "ignore") {
    flags.add(args.functionCategory);
    return outcome("noise", `Function reads as ${name}, which this search ignores.`);
  }
  if (args.track === args.fallbackTrack || !args.trackIsProfileTarget) flags.add("outside_target_track");
  if (["too_junior", "internship_low_value", "too_senior", "executive_level", "deep_specialist"].includes(args.seniorityTag)) flags.add(args.seniorityTag);
  if (args.immigration === "Red") flags.add("immigration_blocker");
  if (args.locationCountry === "US" && args.onsiteRequirement === "onsite") flags.add("us_onsite_work_authorization_friction");
  if (args.languageRequirement === "Unknown") flags.add("language_unclear");
  if (args.functionRole === "monitor") {
    flags.add(args.functionCategory);
    return outcome("low_relevance", `Function reads as ${name}, which this search keeps at monitor at most.`);
  }

  const strongTarget =
    args.track !== args.fallbackTrack &&
    args.trackIsProfileTarget &&
    args.functionRole === "target" &&
    ["target_seniority", "junior_but_possible"].includes(args.seniorityTag) &&
    !["Red", "Amber-Red"].includes(args.immigration);
  if (strongTarget) return outcome("core_relevant", "Strong target track, target function, realistic seniority, and no hard language or immigration blocker.");
  if (args.track !== args.fallbackTrack) return outcome("adjacent_relevant", "Good sector or role fit, but seniority, geography, function, or immigration needs manual review.");
  return outcome("low_relevance", flags.size ? `Weak fit signals: ${Array.from(flags).map((flag) => flag.replaceAll("_", " ")).join(", ")}.` : "Weak role fit despite relevant company/source.");
}

export function scoreJob(job: NormalizedJob, source: Source, profile: JobSearchProfile, options: ScoreOptions = {}): ScoreResult {
  const now = options.now ?? new Date();
  const cleaned = normalizeJobDescription(job.clean_description_text ?? job.description ?? "");
  const weights = profile.scoring_weights;
  const title = normalizeText(job.role_title);
  const rawBody = `${job.role_title} ${job.location} ${job.department ?? ""} ${cleaned.clean_description_text} ${source.sector} ${source.keywords.join(" ")}`;
  const body = normalizeText(rawBody);
  const languageBody = `${job.role_title}\n${job.location}\n${job.department ?? ""}\n${cleaned.clean_description_text}`;
  const reasons: string[] = [];
  const positives: string[] = [];
  const risks = new Set<string>();
  const matched = matches(body, profileKeywords(profile));
  const search = searchFor(profile);
  const fallbackTrack = search.tracks.fallback;
  const function_category = detectFunction(search, { title, text: body, companyType: source.company_type });
  const functionRole = roleOf(search, function_category);
  const functionPreference = profileFunctionPreference(title, body, profile);
  const track = detectTrackFrom(search, { title, text: body, companyType: source.company_type, functionRole });
  const trackIsProfileTarget = isProfileTargetTrack(track, profile);
  const seniorityResult = detectSeniority(title, body, rawBody, function_category, profile, search);
  const language = detectLanguage(languageBody, { title: job.role_title, location: job.location, company: job.company_name }, profile);
  const location = detectCanonicalLocation(job.location, cleaned.clean_description_text);
  const onsite = detectOnsiteRequirement(job.location, cleaned.clean_description_text);
  const immigration = detectImmigration(location, onsite, body, language.language_risk, profile);
  const locationPreference = profileLocationPreference(location, onsite, profile);
  const relevance = classifyRelevance({
    track,
    fallbackTrack,
    functionCategory: function_category,
    functionRole,
    seniorityTag: seniorityResult.seniority_tag,
    languageRisk: language.language_risk,
    languageRequirement: language.language_requirement,
    immigration: immigration.immigration_indicator,
    locationCountry: location.location_country,
    onsiteRequirement: onsite.onsite_requirement,
    trackIsProfileTarget,
    functionPreference
  });

  let role_fit_score = 0;
  let sector_fit_score = 0;
  let strategic_fit_score = 0;
  let timing_score = 0;
  let posting_quality_score = 0;
  let networkability_score = 0;
  let total = 0;

  if (track !== fallbackTrack) {
    const baseTrackScore = (profile.primary_tracks ?? []).includes(track) ? weights.primary_track_bonus : weights.secondary_track_bonus;
    const trackScore = trackIsProfileTarget ? baseTrackScore : Math.floor(baseTrackScore / 2);
    role_fit_score += trackScore;
    total += trackScore;
    positives.push(trackIsProfileTarget ? `Track fit: ${track}` : `Adjacent track: ${track}`);
    reasons.push(`track classification: ${track}${trackIsProfileTarget ? "" : " (outside the profile's target tracks)"}`);
  } else {
    risks.add("low_track_fit");
    reasons.push(`track classification: ${fallbackTrack}`);
  }

  if (functionRole === "target") {
    total += weights.target_function_bonus;
    role_fit_score += 10;
    positives.push("Target function fit");
  } else if (functionRole === "adjacent") {
    total += weights.adjacent_function_bonus;
    positives.push("Adjacent function fit");
  } else {
    total += weights.excluded_function_penalty;
    risks.add(function_category);
  }
  if (functionPreference === "preferred") {
    total += weights.preferred_function_bonus;
    positives.push("Preferred function for this profile");
  } else if (functionPreference === "adjacent") {
    total += Math.max(1, Math.floor(weights.preferred_function_bonus / 2));
    positives.push("Adjacent function for this profile");
  } else if (functionPreference === "excluded") {
    total += weights.excluded_function_penalty;
    risks.add("profile_excluded_function");
  }

  const sectorMatches = profileSectorMatches(body, source, profile);
  if (sectorMatches.length) {
    total += weights.preferred_sector_bonus;
    sector_fit_score += weights.preferred_sector_bonus;
    positives.push(`Sector fit: ${sectorMatches.slice(0, 3).join(", ")}`);
  }

  if (locationPreference.preferred.length) {
    total += weights.preferred_location_bonus;
    positives.push("Preferred geography");
  } else if (locationPreference.acceptable.length) {
    total += weights.acceptable_location_bonus;
    positives.push("Acceptable geography");
  }
  if (locationPreference.avoid.length || locationPreference.avoidOnsite) {
    total += weights.avoid_location_penalty;
    risks.add(locationPreference.avoidOnsite ? "profile_avoid_onsite_location" : "profile_avoid_location");
  }

  if (daysAgo(job.posted_at, now) <= 21 || !job.posted_at) {
    total += 6;
    timing_score += 6;
    positives.push("Fresh or newly discovered posting");
  }

  if (profile.target_company_types.includes(source.company_type)) {
    total += weights.target_company_type_bonus;
    strategic_fit_score += weights.target_company_type_bonus;
  }

  if (source.priority === "High") {
    total += weights.high_priority_source_bonus;
    networkability_score += weights.high_priority_source_bonus;
  }

  if (seniorityResult.seniority_tag === "target_seniority") total += 10;
  if (seniorityResult.seniority_tag === "junior_but_possible") total += 4;
  if (seniorityResult.seniority_tag === "senior_but_possible") total += 1;
  if (seniorityResult.seniority_tag === "too_junior") total -= 15;
  if (seniorityResult.seniority_tag === "internship_low_value") total -= 35;
  if (seniorityResult.seniority_tag === "too_senior" || seniorityResult.seniority_tag === "executive_level") total -= 25;
  if (seniorityResult.seniority_tag === "deep_specialist") total -= 20;

  if (language.language_requirement === "English-friendly") total += weights.english_friendly_bonus;
  if (language.language_requirement === "Local language preferred") risks.add("local_language_preferred");
  if (language.language_risk) {
    total += weights.hard_language_penalty;
    risks.add("language_risk");
  }
  if (language.language_reason.toLowerCase().includes("likely local-language context")) risks.add("likely_local_language_context");
  if (hasPedigreeSignal(body, profile)) risks.add("pedigree_filter_signal");

  total += immigration.immigration_score;
  immigration.immigration_risk_flags.forEach((risk) => risks.add(risk));
  relevance.relevance_risk_flags.forEach((risk) => risks.add(risk));

  if (daysAgo(job.posted_at, now) > 60 && job.posted_at) {
    total -= 8;
    risks.add("stale");
  }

  posting_quality_score = Math.min(10, Math.max(0, Math.floor(cleaned.clean_description_text.length / 600)));
  total += posting_quality_score;

  reasons.push(`function fit: ${function_category.replaceAll("_", " ")} (${functionRole} in this search)`);
  if (functionPreference !== "neutral") reasons.push(`profile function preference: ${functionPreference}`);
  reasons.push(`profile: ${profile.name}`);
  reasons.push(`seniority: ${seniorityResult.seniority_tag.replaceAll("_", " ")}`);
  reasons.push(`relevance: ${relevance.relevance_tier.replaceAll("_", " ")} - ${relevance.relevance_reason}`);
  reasons.push(`language: ${language.language_reason}`);
  reasons.push(`location: ${location.location_reason}`);
  reasons.push(`onsite: ${onsite.onsite_reason}`);
  reasons.push(`immigration: ${immigration.immigration_reason}`);

  const clamped = Math.max(0, Math.min(100, Math.round(total)));
  const recommended_action = actionFromSignals({
    track,
    fallbackTrack,
    functionRole,
    seniorityTag: seniorityResult.seniority_tag,
    languageRisk: language.language_risk,
    immigration: immigration.immigration_indicator,
    relevanceTier: relevance.relevance_tier,
    functionPreference,
    total: clamped,
    applyTodayMin: weights.apply_today_min ?? 58,
    amberRedReviewMin: weights.amber_red_review_min ?? 82
  });

  if (recommended_action !== "apply_today") risks.add(`route_${recommended_action}`);
  if (clamped >= 70 && recommended_action === "apply_today") risks.add("strong_signal");

  const remote_from_home = isRemoteFromProfileLocation(location, onsite, profile);
  const location_preference: LocationPreference =
    locationPreference.avoid.length || locationPreference.avoidOnsite
      ? "avoid"
      : locationPreference.preferred.length || remote_from_home
        ? "preferred"
        : locationPreference.acceptable.length
          ? "acceptable"
          : "other";

  const main_risk_factors = Array.from(risks).filter((risk) => risk !== "strong_signal").slice(0, 8);
  const why_ranked = `${recommended_action.replaceAll("_", " ")}: ${reasons.slice(0, 4).join("; ")}`;

  return {
    role_fit_score: Math.max(0, Math.min(35, role_fit_score)),
    sector_fit_score,
    strategic_fit_score,
    timing_score,
    immigration_score: immigration.immigration_score,
    posting_quality_score,
    networkability_score,
    total_score: clamped,
    score_reason: reasons.slice(0, 5).join("; ") || "Limited signal; review manually.",
    risk_flags: Array.from(risks),
    track,
    seniority: seniorityResult.seniority,
    seniority_tag: seniorityResult.seniority_tag,
    function_category,
    language_requirement: language.language_requirement,
    required_languages: language.required_languages,
    language_risk: language.language_risk,
    language_reason: language.language_reason,
    relevance_tier: relevance.relevance_tier,
    relevance_reason: relevance.relevance_reason,
    relevance_risk_flags: relevance.relevance_risk_flags,
    canonical_location: location.canonical_location,
    location_country: location.location_country,
    location_confidence: location.location_confidence,
    location_reason: location.location_reason,
    onsite_requirement: onsite.onsite_requirement,
    onsite_reason: onsite.onsite_reason,
    visa_indicator: immigration.immigration_indicator,
    immigration_indicator: immigration.immigration_indicator,
    immigration_reason: immigration.immigration_reason,
    immigration_risk_flags: immigration.immigration_risk_flags,
    recommended_action,
    why_ranked,
    function_role: functionRole,
    function_preference: functionPreference,
    location_preference,
    sector_matches: sectorMatches,
    remote_from_home,
    main_positive_factors: positives.slice(0, 8),
    main_risk_factors,
    keywords_matched: Array.from(new Set(matched)).slice(0, 12)
  };
}
