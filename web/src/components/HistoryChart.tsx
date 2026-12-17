"use client";
// Step 6c: what each provider's best current option paid over 24 hours or 7 days.
import { useEffect, useMemo, useRef, useState } from "react";
import type { ApiClient } from "@/lib/api";
import type { CompareResult } from "@/lib/types";
import { formatDecimal, formatMoney, formatUtcDateTime, formatUtcTime } from "@/lib/format";
import {
  hourBuckets,
  niceTicks,
  picksFrom,
  pointsFrom,
  RANGE_HOURS,
  segments,
  seriesSlot,
  type Pick,
  type Point,
  type Range,
  type Series,
} from "@/lib/history";
import { ErrorMessage } from "./StatusMessage";
import styles from "./HistoryChart.module.css";

const HEIGHT = 240;
const M = { top: 12, right: 132, bottom: 28, left: 76 };
const MAX_PAGES = 2; // 200 rows each: enough for 7 days of hourly quotes

interface Props {
  client: ApiClient;
  corridor: string;
  amount: string;
  results: CompareResult[];
}

interface Window { series: Series[]; from: number; to: number }
type Loaded = { key: string; data: Window; error?: undefined } | { key: string; data?: undefined; error: unknown };

async function loadSeries(client: ApiClient, corridor: string, amount: string, picks: Pick[], range: Range, signal: AbortSignal) {
  const to = new Date();
  const from = new Date(to.getTime() - RANGE_HOURS[range] * 3600_000);
  const series = await Promise.all(
    picks.map(async (p) => {
      const quotes = [];
      let cursor: string | undefined;
      for (let page = 0; page < MAX_PAGES; page++) {
        const res = await client.history(
          { corridor, amount, provider: p.provider, variant: p.variant, from: from.toISOString(), to: to.toISOString(), limit: 200, cursor },
          signal,
        );
        quotes.push(...res.data);
        if (!res.next_cursor) break;
        cursor = res.next_cursor;
      }
      return { provider: p.provider, name: p.name, method: p.method, points: pointsFrom(quotes) } satisfies Series;
    }),
  );
  return { series, from: from.getTime(), to: to.getTime() } satisfies Window;
}

export function HistoryChart({ client, corridor, amount, results }: Props) {
  const [range, setRange] = useState<Range>("24h");
  const picks = useMemo(() => picksFrom(results), [results]);
  const picksKey = picks.map((p) => `${p.provider}:${p.variant}`).join("|");
  const key = `${corridor}|${amount}|${range}|${picksKey}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [last, setLast] = useState<Window | null>(null);

  useEffect(() => {
    if (picks.length === 0) return;
    const ac = new AbortController();
    loadSeries(client, corridor, amount, picks, range, ac.signal).then(
      (data) => { setLoaded({ key, data }); setLast(data); },
      (error) => { if (!ac.signal.aborted) setLoaded({ key, error }); },
    );
    return () => ac.abort();
    // picksKey stands for picks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, key]);

  if (picks.length === 0) return null;
  const loading = !loaded || loaded.key !== key;
  const error = !loading && loaded.error !== undefined ? loaded.error : null;
  const win = loading ? last : (loaded.data ?? null);

  return (
    <section aria-labelledby="history-title" className={styles.section}>
      <div className={styles.head}>
        <h2 id="history-title" className={styles.h2}>Price history</h2>
        <div role="group" aria-label="Time range" className={styles.range}>
          {(["24h", "7d"] as const).map((r) => (
            <button key={r} type="button" aria-pressed={range === r} onClick={() => setRange(r)}>
              {r === "24h" ? "24 hours" : "7 days"}
            </button>
          ))}
        </div>
      </div>
      <p className={styles.intro}>
        What the recipient got with each provider&rsquo;s best option today. Point at the chart to see what the sender
        paid. Times in UTC.
      </p>
      {error !== null && <ErrorMessage error={error} />}
      {error === null && !win && <div className={styles.placeholder} role="status" aria-label="Loading history" />}
      {error === null && win && (
        <div className={loading ? styles.updating : undefined}>
          {win.series.every((s) => s.points.length === 0) ? (
            <p className={styles.empty}>No stored quotes for this option in this time range.</p>
          ) : (
            <>
              <DataStartNote series={win.series} from={win.from} />
              <Chart key={range} series={win.series} t0={win.from} now={win.to} range={range} />
            </>
          )}
        </div>
      )}
    </section>
  );
}

function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number | null] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState<number | null>(null); // null until measured
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof ResizeObserver === "undefined") {
      // Old browsers and tests: one measurement, from a callback.
      const id = requestAnimationFrame(() => setWidth(Math.max(280, el.clientWidth || 640)));
      return () => cancelAnimationFrame(id);
    }
    const ro = new ResizeObserver(([e]) => e && setWidth(Math.max(280, Math.floor(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

function Chart(props: { series: Series[]; t0: number; now: number; range: Range }) {
  const [wrapRef, width] = useWidth<HTMLDivElement>();
  return (
    <div className={styles.chartWrap} ref={wrapRef}>
      {width === null ? <div style={{ height: HEIGHT + 30 }} /> : <ChartBody {...props} width={width} />}
    </div>
  );
}

function ChartBody({ series, t0, now, range, width }: { series: Series[]; t0: number; now: number; range: Range; width: number }) {
  const [hover, setHover] = useState<number | null>(null); // index into times
  const narrow = width < 520;
  const right = narrow ? 16 : M.right;
  const plotW = width - M.left - right;
  const plotH = HEIGHT - M.top - M.bottom;

  const all = series.flatMap((s) => s.points);
  const ys = all.map((p) => p.y);
  const lo = Math.min(...ys);
  const hi = Math.max(...ys);
  const pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.005 || 1;
  const ticks = niceTicks(lo - pad, hi + pad, 4);
  const yMin = Math.min(lo - pad, ticks.values[0] ?? lo);
  const yMax = Math.max(hi + pad, ticks.values.at(-1) ?? hi);
  const x = (t: number) => M.left + ((t - t0) / (now - t0)) * plotW;
  const y = (v: number) => M.top + (1 - (v - yMin) / (yMax - yMin)) * plotH;
  const currency = all[0]?.receiveCurrency ?? "";

  const buckets = hourBuckets(series);
  const times = buckets.hours;
  const xTicks = timeTicks(t0, now, range);
  const hoverT = hover !== null ? times[hover] : undefined;

  const pick = (clientX: number, el: Element) => {
    const box = el.getBoundingClientRect();
    const t = t0 + ((clientX - box.left - M.left) / plotW) * (now - t0);
    let best = 0;
    times.forEach((tt, i) => { if (Math.abs(tt - t) < Math.abs(times[best]! - t)) best = i; });
    setHover(times.length ? best : null);
  };

  // End labels: last point of each series, pushed apart to at least 16 px.
  const ends = series
    .map((s, i) => ({ s, i, p: s.points.at(-1) }))
    .filter((e): e is { s: Series; i: number; p: NonNullable<typeof e.p> } => Boolean(e.p))
    .map((e) => ({ ...e, ly: y(e.p.y) }))
    .sort((a, b) => a.ly - b.ly);
  for (let k = 1; k < ends.length; k++) if (ends[k]!.ly - ends[k - 1]!.ly < 16) ends[k]!.ly = ends[k - 1]!.ly + 16;

  return (
    <>
      <ul className={styles.legend} aria-label="Legend">
        {series.map((s, i) => (
          <li key={s.provider}>
            <svg width="18" height="8" aria-hidden="true"><line x1="1" y1="4" x2="17" y2="4" className={styles[`s${seriesSlot(s.provider, i)}`]} strokeWidth="2" strokeLinecap="round" /></svg>
            <span>{s.name}</span> <span className={styles.muted}>{s.method}</span>
          </li>
        ))}
      </ul>
      <svg
        width={width}
        height={HEIGHT}
        role="img"
        aria-label={`Line chart: amount received in ${currency} over the last ${range === "24h" ? "24 hours" : "7 days"}. The table below has the same data.`}
        className={styles.svg}
      >
        {ticks.values.map((v) => (
          <g key={v}>
            <line x1={M.left} x2={M.left + plotW} y1={y(v)} y2={y(v)} className={styles.grid} />
            <text x={M.left - 8} y={y(v)} dy="0.32em" textAnchor="end" className={styles.axis}>
              {formatDecimal(v.toFixed(ticks.decimals), ticks.decimals)}
            </text>
          </g>
        ))}
        <text x={M.left - 8} y={M.top - 2} textAnchor="end" className={styles.axis}>{currency}</text>
        {xTicks.map((t) => (
          <text key={t} x={x(t)} y={HEIGHT - 8} textAnchor="middle" className={styles.axis}>
            {range === "24h" ? formatUtcTime(new Date(t).toISOString()).replace(" UTC", "") : dayLabel(t)}
          </text>
        ))}
        {series.map((s, i) =>
          segments(s.points).map((seg, j) =>
            seg.length === 1 ? (
              <circle key={`${s.provider}-${j}`} cx={x(seg[0]!.t)} cy={y(seg[0]!.y)} r="3" className={styles[`f${seriesSlot(s.provider, i)}`]} />
            ) : (
              <polyline
                key={`${s.provider}-${j}`}
                points={seg.map((p) => `${x(p.t).toFixed(1)},${y(p.y).toFixed(1)}`).join(" ")}
                className={styles[`s${seriesSlot(s.provider, i)}`]}
                fill="none"
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ),
          ),
        )}
        {!narrow &&
          ends.map((e) => (
            <g key={e.s.provider}>
              {Math.abs(e.ly - y(e.p.y)) > 2 && (
                <line x1={x(e.p.t) + 3} y1={y(e.p.y)} x2={M.left + plotW + 6} y2={e.ly} className={styles.leader} />
              )}
              <text x={M.left + plotW + 8} y={e.ly} dy="0.32em" className={styles.endLabel}>
                <tspan className={styles.endName}>{e.s.name}</tspan>
                <tspan x={M.left + plotW + 8} dy="1.1em" className={styles.muted}>{formatDecimal(e.p.value, 2)}</tspan>
              </text>
            </g>
          ))}
        {hoverT !== undefined && (
          <g>
            <line x1={x(hoverT)} x2={x(hoverT)} y1={M.top} y2={M.top + plotH} className={styles.crosshair} />
            {series.map((s, i) => {
              const p = buckets.at(s, hoverT);
              return p ? <circle key={s.provider} cx={x(p.t)} cy={y(p.y)} r="4.5" className={`${styles[`f${seriesSlot(s.provider, i)}`]} ${styles.ring}`} /> : null;
            })}
          </g>
        )}
        <rect
          x={M.left}
          y={M.top}
          width={Math.max(0, plotW)}
          height={plotH}
          fill="transparent"
          tabIndex={0}
          aria-label="Chart points. Use the left and right arrow keys to move."
          className={styles.hit}
          onPointerMove={(e) => pick(e.clientX, e.currentTarget.ownerSVGElement!)}
          onPointerLeave={() => setHover(null)}
          onFocus={() => setHover((h) => h ?? Math.max(0, times.length - 1))}
          onBlur={() => setHover(null)}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") { e.preventDefault(); setHover((h) => Math.max(0, (h ?? times.length) - 1)); }
            if (e.key === "ArrowRight") { e.preventDefault(); setHover((h) => Math.min(times.length - 1, (h ?? -1) + 1)); }
          }}
        />
      </svg>
      {hoverT !== undefined && (
        <div
          className={styles.tooltip}
          style={{ left: Math.min(Math.max(x(hoverT) + 12, 0), width - 210), top: M.top }}
          role="status"
        >
          <div className={styles.ttTime}>Hourly check, {formatUtcDateTime(new Date(hoverT).toISOString())}</div>
          {series.map((s, i) => {
            const p = buckets.at(s, hoverT);
            return (
              <div key={s.provider} className={styles.ttRow}>
                <svg width="14" height="8" aria-hidden="true"><line x1="1" y1="4" x2="13" y2="4" className={styles[`s${seriesSlot(s.provider, i)}`]} strokeWidth="2" strokeLinecap="round" /></svg>
                <strong>{p ? formatMoney(p.value, p.receiveCurrency) : "no data"}</strong>
                <span className={styles.muted}>
                  {s.name}
                  {p?.sender ? `, for ${formatMoney(p.sender, p.sendCurrency)}` : ""}
                </span>
              </div>
            );
          })}
        </div>
      )}
      <HistoryTable series={series} times={times} at={buckets.at} />
    </>
  );
}

function HistoryTable({ series, times, at }: { series: Series[]; times: number[]; at: (s: Series, hour: number) => Point | undefined }) {
  return (
    <details className={styles.tableBox}>
      <summary>Show as a table</summary>
      <table className={styles.table}>
        <caption className={styles.sr}>Amount received by hour (UTC)</caption>
        <thead>
          <tr>
            <th scope="col">Hour (UTC)</th>
            {series.map((s) => <th key={s.provider} scope="col" className={styles.num}>{s.name}</th>)}
          </tr>
        </thead>
        <tbody>
          {[...times].reverse().map((t) => (
            <tr key={t}>
              <th scope="row">{formatUtcDateTime(new Date(t).toISOString())}</th>
              {series.map((s) => {
                const p = at(s, t);
                return (
                  <td key={s.provider} className={styles.num}>
                    {p ? formatMoney(p.value, p.receiveCurrency) : ""}
                    {p?.sender ? <span className={styles.muted}> for {formatMoney(p.sender, p.sendCurrency)}</span> : null}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

function timeTicks(t0: number, t1: number, range: Range): number[] {
  const step = range === "24h" ? 6 * 3600_000 : 24 * 3600_000;
  const out: number[] = [];
  for (let t = Math.ceil(t0 / step) * step; t <= t1; t += step) out.push(t);
  return out;
}

function dayLabel(t: number): string {
  return new Date(t).toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" });
}

// Says when the stored data starts, if that is well after the start of the range.
export function DataStartNote({ series, from }: { series: Series[]; from: number }) {
  const first = Math.min(...series.flatMap((s) => s.points.map((p) => p.t)));
  if (!Number.isFinite(first) || first - from < 6 * 3600_000) return null;
  return (
    <p className={styles.note}>Reminx has stored quotes for this option since {formatUtcDateTime(new Date(first).toISOString())}.</p>
  );
}
