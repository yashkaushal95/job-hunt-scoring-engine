import { Contact } from "./contacts";
import { checkPay, checkPermit, PayCheck, PermitCheck } from "./money";
import { loadOpportunityConfig, Opportunity, OpportunityConfig, scoreOpportunity } from "./opportunity";
import { scoreJob } from "./scoring";
import { JobSearchProfile, NormalizedJob, RecommendedAction, ScoreOptions, ScoreResult, Source } from "./types";
import { normalizeText } from "./utils";

export interface AssessOptions extends ScoreOptions {
  contacts?: Contact[];
  /** Defaults to config/opportunity.json. */
  opportunity?: OpportunityConfig;
  /** Your own 0-to-10 read of a role, by job id. */
  yourCalls?: Record<string, number>;
}

/** Everything the engine says about one posting. */
export interface Assessment {
  /** The fit route and its reasons, after the pay and permit gates. */
  result: ScoreResult;
  opportunity: Opportunity;
  pay: PayCheck;
  permit: PermitCheck;
}

const SHORTLIST_ROUTES = new Set<RecommendedAction>(["apply_today", "review_today", "network_first"]);

function withRoute(result: ScoreResult, action: RecommendedAction, risk: string): ScoreResult {
  const risks = result.risk_flags.filter((flag) => !flag.startsWith("route_") && flag !== "strong_signal");
  if (action !== "apply_today") risks.push(`route_${action}`);
  risks.unshift(risk);
  const main = (result.main_risk_factors ?? []).filter((flag) => !flag.startsWith("route_"));
  const before = (result.recommended_action ?? "monitor").replaceAll("_", " ");
  return { ...result, recommended_action: action, risk_flags: risks, main_risk_factors: [risk, ...main].slice(0, 8), why_ranked: `${action.replaceAll("_", " ")}: ${risk.replaceAll("_", " ")} (the fit rules alone said ${before})` };
}

/** A company type or stage the profile rules out, as a gate name. */
function excludedCompany(source: Source, profile: JobSearchProfile) {
  const same = (a: string | undefined, b: string) => normalizeText(a ?? "") === normalizeText(b);
  if ((profile.avoid_company_types ?? []).some((type) => same(source.company_type, type))) return "company_type_excluded";
  if (source.stage && (profile.avoid_stages ?? []).some((stage) => same(source.stage, stage))) return "company_stage_excluded";
  return undefined;
}

/**
 * Runs the fit rules, then the gates: a company type or stage you rule out routes a role to ignore, stated pay below your walk-away routes a role to ignore, and
 * stated pay below a permit floor moves a shortlisted role abroad to monitor. Then scores the
 * opportunity out of 100.
 */
export function assessJob(job: NormalizedJob, source: Source, profile: JobSearchProfile, options: AssessOptions = {}): Assessment {
  const now = options.now ?? new Date();
  let result = scoreJob(job, source, profile, { now });
  const pay = checkPay(job, profile);
  const permit = checkPermit(job, result, profile, now);
  let gate: string | undefined;
  const companyGate = excludedCompany(source, profile);
  if (companyGate && result.recommended_action !== "ignore") {
    gate = companyGate;
    result = withRoute(result, "ignore", gate);
  }
  if (pay.status === "below_walk_away" && result.recommended_action !== "ignore") {
    gate = "pay_below_walk_away";
    result = withRoute(result, "ignore", gate);
  } else if (pay.status === "below_target") result = { ...result, risk_flags: [...result.risk_flags, "pay_below_target"] };
  if (permit.status === "below_floor" && SHORTLIST_ROUTES.has(result.recommended_action ?? "monitor")) {
    gate = "salary_below_permit_floor";
    result = withRoute(result, "monitor", gate);
  } else if (permit.status === "no_rule") result = { ...result, risk_flags: [...result.risk_flags, "no_permit_rule"] };
  const opportunity = scoreOpportunity(job, source, result, profile, options.opportunity ?? loadOpportunityConfig(profile.opportunity_config), {
    contacts: options.contacts,
    yourCall: job.id ? options.yourCalls?.[job.id] : undefined,
    permit,
    now
  });
  return { result, opportunity: gate ? { ...opportunity, gate, shortlist: false } : opportunity, pay, permit };
}
