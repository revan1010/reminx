// Freshness of the data for the badge. Pure logic, no network.
import type { DataStatus } from "./types";

export type FreshnessLevel = "ok" | "warn" | "stale" | "unknown";

export interface Freshness {
  level: FreshnessLevel;
  // Oldest last success of the provider quote jobs: all providers have data from this time or newer.
  quotesUpdatedAt: string | null;
  staleJobs: string[];
}

const QUOTE_JOB = /^remittance:/;

// "stale": a provider quote job has no success in the stale window.
// "warn": only the reference-rate or network-fee job is stale (cost % and routes may be older).
export function freshnessOf(status: DataStatus | null): Freshness {
  if (!status || status.data.length === 0) return { level: "unknown", quotesUpdatedAt: null, staleJobs: [] };
  const quoteJobs = status.data.filter((j) => QUOTE_JOB.test(j.job));
  const staleJobs = status.data.filter((j) => j.stale).map((j) => j.job);
  let oldest: string | null = null;
  let missing = false;
  for (const j of quoteJobs) {
    if (!j.last_success_at) {
      missing = true;
      continue;
    }
    if (oldest === null || Date.parse(j.last_success_at) < Date.parse(oldest)) oldest = j.last_success_at;
  }
  const quoteStale = quoteJobs.some((j) => j.stale) || missing || quoteJobs.length === 0;
  const level: FreshnessLevel = quoteStale ? "stale" : staleJobs.length > 0 ? "warn" : "ok";
  return { level, quotesUpdatedAt: oldest, staleJobs };
}

export const JOB_TEXT: Record<string, string> = {
  "remittance:wise": "Wise quotes",
  "remittance:western_union": "Western Union quotes",
  fx: "reference exchange rates and exchange prices",
  "network-fees": "blockchain network fees",
};

export function jobText(job: string): string {
  return JOB_TEXT[job] ?? job;
}
