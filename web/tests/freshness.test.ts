import { describe, expect, it } from "vitest";
import { freshnessOf, jobText } from "@/lib/freshness";
import type { DataStatus } from "@/lib/types";

const job = (name: string, at: string | null, stale = false) => ({
  job: name,
  last_run: null,
  last_success_at: at,
  stale,
});
const status = (...data: ReturnType<typeof job>[]): DataStatus => ({ checked_at: "2026-12-17T23:00:00Z", stale_after_hours: 2, data });

describe("freshnessOf", () => {
  it("is ok and gives the oldest provider success when nothing is stale", () => {
    const f = freshnessOf(status(
      job("remittance:wise", "2026-12-17T23:03:00Z"),
      job("remittance:western_union", "2026-12-17T23:02:00Z"),
      job("fx", "2026-12-17T22:08:00Z"),
    ));
    expect(f).toEqual({ level: "ok", quotesUpdatedAt: "2026-12-17T23:02:00Z", staleJobs: [] });
  });
  it("warns when only fx or network fees are stale", () => {
    const f = freshnessOf(status(job("remittance:wise", "2026-12-17T23:03:00Z"), job("fx", "2026-12-17T19:00:00Z", true)));
    expect(f.level).toBe("warn");
    expect(f.staleJobs).toEqual(["fx"]);
  });
  it("is stale when a provider job is stale or never succeeded", () => {
    expect(freshnessOf(status(job("remittance:wise", "2026-12-17T19:00:00Z", true))).level).toBe("stale");
    expect(freshnessOf(status(job("remittance:wise", null), job("fx", "2026-12-17T23:00:00Z"))).level).toBe("stale");
  });
  it("is unknown with no data", () => {
    expect(freshnessOf(null).level).toBe("unknown");
    expect(freshnessOf(status()).level).toBe("unknown");
  });
  it("names jobs in plain words", () => {
    expect(jobText("remittance:wise")).toBe("Wise quotes");
    expect(jobText("other")).toBe("other");
  });
});
