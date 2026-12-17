import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ApiClient } from "@/lib/api";
import type { CompareResponse, HistoryPage, Quote } from "@/lib/types";
import { hourBuckets, niceTicks, picksFrom, pointsFrom, segments, seriesSlot, type Series } from "@/lib/history";
import { DataStartNote, HistoryChart } from "@/components/HistoryChart";
import compareMxRaw from "./fixtures/compare-us-mx-100.json";
import historyRaw from "./fixtures/history-us-mx-100-wise.json";

const compareMx = compareMxRaw as unknown as CompareResponse;
const base = (historyRaw as unknown as HistoryPage).data[0]!;

function q(observed_at: string, recipient_amount: string | null, extra: Partial<Quote> = {}): Quote {
  return { ...base, observed_at, recipient_amount, ...extra };
}

describe("history helpers", () => {
  it("picks each provider's best current option", () => {
    const picks = picksFrom(compareMx.results);
    expect(picks.map((p) => p.provider)).toEqual(["wise", "western_union"]);
    expect(picks[0]).toMatchObject({ name: "Wise", variant: "wise_v4_comparison:DIRECT_DEBIT>BANK_TRANSFER", method: "Bank account → Bank deposit" });
  });

  it("makes points oldest first, keeps decimal strings, drops bad rows and duplicates", () => {
    const pts = pointsFrom([
      q("2026-12-17T22:03:00Z", "1958.78000000"),
      q("2026-12-17T22:03:00Z", "1.00"),
      q("2026-12-17T21:03:00Z", "1960.12345678"),
      q("2026-12-17T20:03:00Z", null),
      q("bad", "1"),
    ]);
    expect(pts.map((p) => p.value)).toEqual(["1960.12345678", "1958.78000000"]);
    expect(pts[0]!.y).toBeCloseTo(1960.12345678);
  });

  it("breaks the line at gaps longer than 3 hours", () => {
    const pts = pointsFrom(["01", "02", "06", "07"].map((h) => q(`2026-12-17T${h}:00:00Z`, "1")));
    expect(segments(pts).map((s) => s.length)).toEqual([2, 2]);
  });

  it("groups by UTC hour; the newest point of an hour wins", () => {
    const wise: Series = { provider: "wise", name: "Wise", method: "", points: pointsFrom([q("2026-12-17T10:03:00Z", "1"), q("2026-12-17T10:40:00Z", "2"), q("2026-12-17T11:03:00Z", "3")]) };
    const wu: Series = { provider: "western_union", name: "WU", method: "", points: pointsFrom([q("2026-12-17T10:02:00Z", "9")]) };
    const b = hourBuckets([wise, wu]);
    expect(b.hours.map((h) => new Date(h).toISOString())).toEqual(["2026-12-17T10:00:00.000Z", "2026-12-17T11:00:00.000Z"]);
    expect(b.at(wise, b.hours[0]!)?.value).toBe("2");
    expect(b.at(wu, b.hours[0]!)?.value).toBe("9");
    expect(b.at(wu, b.hours[1]!)).toBeUndefined();
  });

  it("makes round axis ticks", () => {
    expect(niceTicks(1948, 1966, 4).values).toEqual([1950, 1955, 1960, 1965]);
    expect(niceTicks(0.91, 0.95, 4)).toEqual({ values: [0.91, 0.92, 0.93, 0.94, 0.95], decimals: 2 });
    expect(niceTicks(100, 100).values.length).toBeGreaterThan(0);
  });

  it("keeps a fixed color slot per provider", () => {
    expect(seriesSlot("wise", 5)).toBe(1);
    expect(seriesSlot("western_union", 0)).toBe(2);
    expect(seriesSlot("other", 0)).toBe(3);
  });
});

function fakeClient(history: ApiClient["history"]): ApiClient {
  return {
    corridors: async () => [],
    dataStatus: async () => { throw new Error("not used"); },
    compare: async () => compareMx,
    history,
  };
}

const page = (data: Quote[], next_cursor: string | null = null): HistoryPage => ({ checked_at: "", stale_after_hours: 2, data, next_cursor, from: "", to: "" });

describe("HistoryChart", () => {
  it("asks for each provider's best option, draws lines, and has a table view", async () => {
    const now = Date.now();
    const iso = (hAgo: number) => new Date(now - hAgo * 3600_000).toISOString();
    const history = vi.fn<ApiClient["history"]>(async (p) =>
      page(p.provider === "wise"
        ? [q(iso(1), "1958.78000000"), q(iso(2), "1960.10000000")]
        : [q(iso(1), "1947.00000000", { sender_total: "101.99000000" })]),
    );
    render(<HistoryChart client={fakeClient(history)} corridor="US-MX" amount="100" results={compareMx.results} />);
    await waitFor(() => expect(screen.getByRole("img", { name: /Line chart/ })).toBeInTheDocument());
    expect(history).toHaveBeenCalledTimes(2);
    expect(history.mock.calls[0]![0]).toMatchObject({ corridor: "US-MX", amount: "100", provider: "wise", variant: "wise_v4_comparison:DIRECT_DEBIT>BANK_TRANSFER", limit: 200 });
    const legend = screen.getByRole("list", { name: "Legend" });
    expect(within(legend).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Wise Bank account → Bank deposit",
      "Western Union Bank account → Bank deposit",
    ]);
    const table = screen.getByRole("table", { name: /Amount received by hour/ });
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(1 + 2);
    expect(rows[1]).toHaveTextContent("1,958.78 MXN");
    expect(rows[1]).toHaveTextContent("1,947.00 MXN for 101.99 USD");
  });

  it("shows the tooltip from the keyboard with all series", async () => {
    const iso = new Date(Date.now() - 3600_000).toISOString();
    const history = vi.fn<ApiClient["history"]>(async (p) => page([q(iso, p.provider === "wise" ? "1958.78" : "1947.00")]));
    render(<HistoryChart client={fakeClient(history)} corridor="US-MX" amount="100" results={compareMx.results} />);
    const hit = await screen.findByLabelText(/Chart points/);
    fireEvent.focus(hit);
    const tip = await screen.findByText(/Hourly check/);
    expect(tip.parentElement).toHaveTextContent("1,958.78 MXN");
    expect(tip.parentElement).toHaveTextContent("1,947.00 MXN");
  });

  it("switches to 7 days and asks again", async () => {
    const history = vi.fn<ApiClient["history"]>(async () => page([q(new Date().toISOString(), "1")]));
    render(<HistoryChart client={fakeClient(history)} corridor="US-MX" amount="100" results={compareMx.results} />);
    await screen.findByRole("img", { name: /Line chart/ });
    fireEvent.click(screen.getByRole("button", { name: "7 days" }));
    await waitFor(() => expect(history).toHaveBeenCalledTimes(4));
    const p = history.mock.calls[2]![0];
    expect(Date.parse(p.to!) - Date.parse(p.from!)).toBe(168 * 3600_000);
    expect(screen.getByRole("button", { name: "7 days" })).toHaveAttribute("aria-pressed", "true");
  });

  it("follows the cursor to a second page, but not further", async () => {
    const history = vi.fn<ApiClient["history"]>(async (p) => page([q(new Date().toISOString(), "1")], p.cursor ? "again" : "next"));
    render(<HistoryChart client={fakeClient(history)} corridor="US-MX" amount="100" results={compareMx.results.slice(0, 1)} />);
    await screen.findByRole("img", { name: /Line chart/ });
    expect(history).toHaveBeenCalledTimes(2);
    expect(history.mock.calls[1]![0].cursor).toBe("next");
  });

  it("shows an empty state and an error", async () => {
    const { unmount } = render(<HistoryChart client={fakeClient(async () => page([]))} corridor="US-MX" amount="100" results={compareMx.results} />);
    expect(await screen.findByText(/No stored quotes/)).toBeInTheDocument();
    unmount();
    render(<HistoryChart client={fakeClient(async () => { throw new Error("x"); })} corridor="US-MX" amount="100" results={compareMx.results} />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  it("says when the stored data starts", () => {
    const from = Date.parse("2026-12-10T00:00:00Z");
    const s: Series = { provider: "wise", name: "Wise", method: "", points: pointsFrom([q("2026-12-16T18:03:00Z", "1")]) };
    render(<DataStartNote series={[s]} from={from} />);
    expect(screen.getByText(/since 2026-12-16 18:03 UTC/)).toBeInTheDocument();
  });
});
