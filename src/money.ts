import { JobSearchProfile, NormalizedJob, Period, PermitRule, ScoreResult } from "./types";
import { daysAgo, normalizeText, wholeWordMatches } from "./utils";

export type PayStatus = "no_policy" | "not_stated" | "not_comparable" | "below_walk_away" | "below_target" | "meets_target";

export interface PayCheck {
  status: PayStatus;
  note: string;
}

export type PermitStatus = "not_needed" | "no_rule" | "salary_not_stated" | "not_comparable" | "below_floor" | "meets_floor";

export interface PermitCheck {
  status: PermitStatus;
  rule?: string;
  route?: string;
  notes: string[];
}

/** Converts an amount between a monthly and a yearly figure. */
export function convertPeriod(amount: number, from: Period, to: Period) {
  if (from === to) return amount;
  return from === "month" ? amount * 12 : amount / 12;
}

function money(amount: number, currency: string, period: Period) {
  return `${currency} ${Math.round(amount).toLocaleString("en-US")} a ${period}`;
}

/** The top of a stated range, or its only figure. */
function statedTop(job: NormalizedJob) {
  const salary = job.salary;
  if (!salary) return undefined;
  const top = salary.max ?? salary.min;
  return typeof top === "number" && Number.isFinite(top) ? { amount: top, currency: salary.currency, period: salary.period } : undefined;
}

/**
 * Compares stated pay with your walk-away and target. The top of the range is used, because
 * that is the most the employer has said it will pay. Currencies are never converted.
 */
export function checkPay(job: NormalizedJob, profile: JobSearchProfile): PayCheck {
  const policy = profile.pay;
  if (!policy) return { status: "no_policy", note: "No pay policy in the profile." };
  const top = statedTop(job);
  if (!top) return { status: "not_stated", note: "Pay not stated: ask for the band before you give a number." };
  if (normalizeText(top.currency) !== normalizeText(policy.currency)) {
    return { status: "not_comparable", note: `Pay stated in ${top.currency}; your lines are in ${policy.currency}. Convert it yourself before deciding.` };
  }
  const amount = convertPeriod(top.amount, top.period, policy.period);
  const shown = money(amount, policy.currency, policy.period);
  if (amount < policy.walk_away) return { status: "below_walk_away", note: `Top of the stated range (${shown}) is below your walk-away (${money(policy.walk_away, policy.currency, policy.period)}).` };
  if (amount < policy.target) return { status: "below_target", note: `Top of the stated range (${shown}) is under your target (${money(policy.target, policy.currency, policy.period)}). Go ahead only on the conditions you set in advance.` };
  return { status: "meets_target", note: `Top of the stated range (${shown}) meets your target.` };
}

function isHomeMarket(result: ScoreResult, profile: JobSearchProfile) {
  if (result.remote_from_home) return true;
  const country = result.location_country ?? "";
  if (!country || country === "Unknown") return true;
  return wholeWordMatches(country, profile.immigration_rules.no_penalty_countries).length > 0;
}

function findRule(result: ScoreResult, rules: PermitRule[]) {
  const text = `${result.canonical_location ?? ""} ${result.location_country ?? ""}`;
  return rules.find((rule) => wholeWordMatches(text, rule.match).length > 0);
}

/**
 * For roles outside your home market: finds your permit rule for the location, compares stated pay
 * with the route's salary floor, and reminds you of sponsor lists and floors that need re-checking.
 */
export function checkPermit(job: NormalizedJob, result: ScoreResult, profile: JobSearchProfile, now: Date = new Date()): PermitCheck {
  if (isHomeMarket(result, profile)) return { status: "not_needed", notes: [] };
  const rule = findRule(result, profile.permits ?? []);
  if (!rule) {
    return { status: "no_rule", notes: [`No permit rule for ${result.location_country}. Add one to the profile (route, salary floor, sponsor list) before spending time on this role.`] };
  }
  const notes: string[] = [];
  if (rule.sponsor_list_required) notes.push(`Check the employer is on the sponsor list${rule.sponsor_list_url ? ` (${rule.sponsor_list_url})` : ""}.`);
  if (rule.salary_floor !== undefined) {
    if (!rule.verified_on) notes.push(`The ${rule.route} floor in your profile has no verified date. Check it on the official site.`);
    else if (daysAgo(rule.verified_on, now) > 365) notes.push(`The ${rule.route} floor was last verified on ${rule.verified_on}. Thresholds change, often each January: re-check it.`);
  }
  if (rule.note) notes.push(rule.note);
  const base = { rule: rule.name, route: rule.route };
  if (rule.salary_floor === undefined) return { status: "meets_floor", ...base, notes };
  const floorCurrency = rule.currency ?? "";
  const floorPeriod = rule.period ?? "year";
  const top = statedTop(job);
  const floorText = money(rule.salary_floor, floorCurrency, floorPeriod);
  if (!top) return { status: "salary_not_stated", ...base, notes: [`Pay not stated; the ${rule.route} floor is ${floorText}. Ask for the band early.`, ...notes] };
  if (normalizeText(top.currency) !== normalizeText(floorCurrency)) {
    return { status: "not_comparable", ...base, notes: [`Pay stated in ${top.currency}; the floor is in ${floorCurrency}. Compare them yourself.`, ...notes] };
  }
  const amount = convertPeriod(top.amount, top.period, floorPeriod);
  if (amount < rule.salary_floor) {
    return { status: "below_floor", ...base, notes: [`Top of the stated range (${money(amount, floorCurrency, floorPeriod)}) is below the ${rule.route} floor (${floorText}).`, ...notes] };
  }
  return { status: "meets_floor", ...base, notes };
}
