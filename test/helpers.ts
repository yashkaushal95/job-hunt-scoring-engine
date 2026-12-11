import { readFileSync } from "node:fs";
import { loadProfile } from "../src/profile";
import { NormalizedJob, Source } from "../src/types";

const jobsFile = JSON.parse(readFileSync("data/jobs.json", "utf8")) as { as_of: string; jobs: NormalizedJob[] };

export const jobs = jobsFile.jobs;
export const sources = JSON.parse(readFileSync("data/sources.json", "utf8")) as Source[];
export const now = new Date(`${jobsFile.as_of}T12:00:00Z`);
export const delhi = loadProfile("profiles/delhi-strategy.json");
export const berlin = loadProfile("profiles/berlin-product.json");

export function job(id: string) {
  const found = jobs.find((item) => item.id === id);
  if (!found) throw new Error(`no job ${id}`);
  return found;
}

export function sourceFor(item: NormalizedJob) {
  const found = sources.find((source) => source.id === item.source_id);
  if (!found) throw new Error(`no source ${item.source_id}`);
  return found;
}
