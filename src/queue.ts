import { AssessOptions, assessJob, Assessment } from "./assess";
import { loadOpportunityConfig } from "./opportunity";
import { JobSearchProfile, NormalizedJob, RecommendedAction, Source } from "./types";

export interface ScoredJob extends Assessment {
  job: NormalizedJob;
  source: Source;
}

export const ACTION_ORDER: RecommendedAction[] = ["apply_today", "review_today", "network_first", "monitor", "ignore"];

export function scoreAll(jobs: NormalizedJob[], sources: Source[], profile: JobSearchProfile, options: AssessOptions = {}): ScoredJob[] {
  const byId = new Map(sources.map((source) => [source.id, source]));
  const resolved: AssessOptions = { ...options, opportunity: options.opportunity ?? loadOpportunityConfig(profile.opportunity_config) };
  return jobs.map((job) => {
    const source = byId.get(job.source_id);
    if (!source) throw new Error(`Job ${job.id ?? job.role_title} points to unknown source "${job.source_id}".`);
    return { job, source, ...assessJob(job, source, profile, resolved) };
  });
}

/** Groups scored jobs by route; within a route, the highest opportunity score comes first. */
export function buildQueue(scored: ScoredJob[]): Record<RecommendedAction, ScoredJob[]> {
  const queue = Object.fromEntries(ACTION_ORDER.map((action) => [action, [] as ScoredJob[]])) as Record<RecommendedAction, ScoredJob[]>;
  for (const item of scored) queue[item.result.recommended_action ?? "monitor"].push(item);
  for (const action of ACTION_ORDER) queue[action].sort((a, b) => b.opportunity.total - a.opportunity.total || b.result.total_score - a.result.total_score);
  return queue;
}
