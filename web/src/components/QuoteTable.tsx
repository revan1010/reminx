"use client";
import { Fragment, useState } from "react";
import type { CompareResult, Reference } from "@/lib/types";
import {
  categoryText,
  flagLabel,
  flagText,
  formatDelivery,
  formatMoney,
  formatPercent,
  formatRate,
  formatUtcDateTime,
  formatUtcTime,
  methodText,
} from "@/lib/format";
import styles from "./QuoteTable.module.css";

const FIRST_ROWS = 10;

interface Props {
  results: CompareResult[];
  reference: Reference | null;
  sourceCurrency: string;
  destCurrency: string;
}

export function QuoteTable({ results, reference, sourceCurrency, destCurrency }: Props) {
  const [showAll, setShowAll] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const rows = showAll ? results : results.slice(0, FIRST_ROWS);

  return (
    <div>
      <table className={styles.table}>
        <caption className={styles.caption}>
          Direct quotes, best first: the most {destCurrency} for each {sourceCurrency} you pay.
        </caption>
        <thead>
          <tr>
            <th scope="col">#</th>
            <th scope="col">Provider and method</th>
            <th scope="col" className={styles.num}>They receive</th>
            <th scope="col" className={styles.num}>You pay</th>
            <th scope="col" className={styles.num}>Rate</th>
            <th scope="col" className={styles.num}>Cost</th>
            <th scope="col">Speed</th>
            <th scope="col"><span className={styles.sr}>Details</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const q = r.quote;
            const isOpen = open === r.quote_id;
            const detailsId = `quote-${r.quote_id}`;
            return (
              <Fragment key={r.quote_id}>
                <tr className={r.rank === 1 ? styles.best : undefined}>
                  <td data-label="Rank" className={styles.rank}>{r.rank}</td>
                  <td data-label="Provider">
                    <div className={styles.provider}>{q.provider_name}</div>
                    <div className={styles.method}>
                      {categoryText(q.pay_in?.category)} → {categoryText(q.pay_out?.category)}
                      {q.payout_service ? ` (${q.payout_service})` : ""}
                    </div>
                    {r.flags.length > 0 && (
                      <ul className={styles.flags} aria-label="Flags">
                        {r.flags.map((f) => (
                          <li key={f} className={styles.flag} title={flagText(f)}>{flagLabel(f)}</li>
                        ))}
                      </ul>
                    )}
                  </td>
                  <td data-label="They receive" className={`${styles.num} ${styles.receive}`}>
                    {formatMoney(q.recipient_amount, q.receive_currency)}
                  </td>
                  <td data-label="You pay" className={styles.num}>{formatMoney(q.sender_total, q.send_currency)}</td>
                  <td data-label="Rate" className={styles.num}>{formatRate(r.effective_rate)}</td>
                  <td data-label="Cost" className={styles.num}>{formatPercent(r.implied_cost_pct)}</td>
                  <td data-label="Speed">{q.delivery?.speed_label ?? formatDelivery(q.delivery?.min_minutes, q.delivery?.max_minutes)}</td>
                  <td className={styles.action}>
                    <button
                      type="button"
                      className={styles.toggle}
                      aria-expanded={isOpen}
                      aria-controls={detailsId}
                      aria-label={`Details for ${q.provider_name}, rank ${r.rank}`}
                      onClick={() => setOpen(isOpen ? null : r.quote_id)}
                    >
                      {isOpen ? "Hide" : "Details"}
                    </button>
                  </td>
                </tr>
                {isOpen && (
                  <tr id={detailsId} className={styles.detailsRow}>
                    <td colSpan={8}>
                      <QuoteDetails result={r} reference={reference} />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      {results.length > FIRST_ROWS && (
        <button type="button" className={styles.more} onClick={() => setShowAll(!showAll)}>
          {showAll ? `Show the first ${FIRST_ROWS}` : `Show all ${results.length} quotes`}
        </button>
      )}
      <p className={styles.footnote}>
        <strong>Rate</strong>: {destCurrency} received for each {sourceCurrency} you pay, fees included.{" "}
        <strong>Cost</strong>: how much less they receive than at the reference exchange rate
        {reference ? ` (${formatRate(reference.rate)} at ${formatUtcTime(reference.observed_at)})` : ""}. It is an
        estimate, not the fee the provider shows.
      </p>
    </div>
  );
}

const INCLUSION_TEXT: Record<string, string> = {
  included_in_sender_total: "included in what you pay",
  added_on_top: "added on top of the amount sent",
};

function QuoteDetails({ result: r, reference }: { result: CompareResult; reference: Reference | null }) {
  const q = r.quote;
  const fee = q.fee;
  return (
    <dl className={styles.details}>
      <div><dt>Fee</dt><dd>{fee ? `${formatMoney(fee.amount, fee.currency)}${fee.inclusion && INCLUSION_TEXT[fee.inclusion] ? `, ${INCLUSION_TEXT[fee.inclusion]}` : ""}` : "unknown"}</dd></div>
      <div><dt>Provider exchange rate</dt><dd>{formatRate(q.rate)}</dd></div>
      <div><dt>Reference rate</dt><dd>{reference ? `${formatRate(reference.rate)} (${reference.is_fallback ? "backup source, " : ""}${formatUtcDateTime(reference.observed_at)})` : "unknown"}</dd></div>
      <div><dt>At the reference rate they would get</dt><dd>{formatMoney(r.benchmark_recipient, q.receive_currency)}</dd></div>
      <div><dt>Cost in {q.send_currency}</dt><dd>{formatMoney(r.implied_cost, q.send_currency)} ({formatPercent(r.implied_cost_pct)})</dd></div>
      <div><dt>Pay with</dt><dd>{methodText(q.pay_in?.code)}</dd></div>
      <div><dt>Receive by</dt><dd>{methodText(q.pay_out?.code)}{q.payout_service ? `, ${q.payout_service}` : ""}</dd></div>
      <div><dt>Quote time</dt><dd>{formatUtcDateTime(q.observed_at)}</dd></div>
      <div><dt>Quote type</dt><dd>{q.quote_type === "indicative" ? "Indicative (not a guaranteed price)" : q.quote_type}</dd></div>
      <div><dt>Reminx quote id</dt><dd>{q.id}</dd></div>
      {r.flags.length > 0 && (
        <div className={styles.wide}><dt>Flags</dt><dd><ul>{r.flags.map((f) => <li key={f}>{flagText(f)}</li>)}</ul></dd></div>
      )}
    </dl>
  );
}
