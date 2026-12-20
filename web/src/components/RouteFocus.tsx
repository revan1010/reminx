import type { ChatComparison, ChatHistory, Payment } from "@/lib/chat";
import { chainName, flagText, formatDelivery, formatMoney, formatRate, formatUtcDateTime, methodText, venueName } from "@/lib/format";
import { Mark } from "./Mark";
import styles from "./PaymentPaths.module.css";

export function paymentName(row: Payment) {
  return "asset" in row ? row.asset : "provider_name" in row ? row.provider_name : row.name;
}

export function payIn(row: Extract<Payment,{provider_name:string}>) {
  return methodText(row.pay_in_method === "AC" ? row.pay_in : row.pay_in_method || row.pay_in);
}

type Step = [string, string];
function journey(row: Payment, {currency,view,reference}: ChatComparison): Step[] {
  const coin = "asset" in row ? row : null;
  const direct = "provider_name" in row ? row : null;
  const funding = coin ? (coin.funding_method === "ach" ? "ACH" : methodText(coin.funding_method)) : "";
  const buy = venueName(coin?.legs.find(l => l.leg === "onramp")?.venue ?? "");
  const sell = venueName(coin?.offramp ?? "");
  const fee = (value?: string | null, unit?: string | null) => value == null ? "Unknown" : formatMoney(value,unit);
  if (view === "recipient") return [
    ["Payout currency", currency],
    ["Delivery method", direct ? methodText(direct.pay_out) : "Unverified"],
    ["Recipient account or ID requirements", "Unverified"],
    ["Confirm before sending", coin ? sell : paymentName(row)],
  ];
  if (view === "time") {
    if (coin) return [
      ["Funding · " + funding, coin.timing?.funding || "Unknown"],
      [chainName(coin.chain), coin.timing?.network || "Unknown"],
      ["Payout · " + sell, coin.timing?.payout || "Unknown"],
    ];
    return [["Delivery", direct ? formatDelivery(direct.delivery_minutes?.[0],direct.delivery_minutes?.[1],direct.delivery) :
      ("speed" in row && row.speed) || "Unknown"]];
  }
  if (view === "fees") {
    const lines: Step[] = [["Effective rate", formatRate(row.effective_rate) + " " + currency + "/USD"]];
    if (reference) lines.push(["Reference rate", formatRate(reference) + " " + currency + "/USD"]);
    if (coin) for (const leg of coin.legs) lines.push([
      (leg.leg === "transfer" ? chainName(coin.chain) : venueName(leg.venue)) + " fee", fee(leg.fee,leg.fee_currency),
    ]);
    if (direct) lines.push(["Listed fee",fee(direct.fee,direct.fee_currency)]);
    if ("name" in row) lines.push(["Typical total cost", fee(row.total_cost_usd?.typical,"USD")]);
    return lines;
  }
  if (coin) return [
    ["Fund by " + funding, formatMoney(row.sender_total,"USD")],
    ["Buy " + coin.asset, buy], ["Transfer",chainName(coin.chain)], ["Convert to " + currency, sell],
  ];
  return [[direct ? payIn(direct) : "Send", formatMoney(row.sender_total,"USD")],
          ["Provider", paymentName(row)], ["Receive", direct ? methodText(direct.pay_out) : currency]];
}

const titles = {flow:"How it moves", fees:"Rates and fees", recipient:"Recipient checklist", time:"Estimated timing", compare:"Comparison"};

export function RouteFocus({row,data}: {row:Payment; data:ChatComparison}) {
  const title = titles[data.view ?? "flow"];
  const name = paymentName(row);
  const flags = (row.flags ?? []).filter(f => f !== "estimated" && f !== "stale");
  return <section className={styles.focus} aria-label={title}>
    <div className={styles.brand}><Mark name={name}/>{name} · {title}</div>
    {row.flags?.includes("stale") && <strong>Old data</strong>}
    <ol className={styles.track} data-connected={data.view === "flow" || data.view === "time"}>
      {journey(row,data).map(([label,value],i) => <li key={i}>
        <span>{label}</span><b>{value}</b>
      </li>)}
    </ol>
    {data.view !== "recipient" && <div className={styles.total}>
      {"provider_name" in row ? "Direct quote" : "Estimated payout"} <b>{formatMoney(row.recipient_amount,data.currency)}</b>
    </div>}
    {"provider_name" in row ? <small>Observed {formatUtcDateTime(row.observed_at)}</small> :
      <small>Estimate · Fees checked {row.fees_checked_on || "on an unknown date"}</small>}
    {flags.length > 0 && <details><summary>What could change?</summary>
      {flags.map(f => <div key={f}>{flagText(f)}</div>)}</details>}
  </section>;
}

export function PayoutRange({data}: {data:ChatHistory}) {
  return <section className={styles.paths} aria-label="Payout history">
    <b>Direct payout history · {formatMoney(data.amount,"USD")}</b>
    <small>{formatUtcDateTime(data.from)} – {formatUtcDateTime(data.to)}</small>
    {data.partial && <small>Partial history</small>}
    {data.series.map((s,i) => {
      const low = Number(s.lowest.recipient_amount), high = Number(s.highest.recipient_amount);
      const position = high === low ? 50 : 100 * (Number(s.last.recipient_amount) - low) / (high - low);
      return <div className={styles.focus} key={i}>
        <div className={styles.brand}><Mark name={s.provider_name}/>{s.provider_name} · {methodText(s.pay_in)} → {methodText(s.pay_out)}</div>
        <div className={styles.line}><span>Latest</span><strong>{formatMoney(s.last.recipient_amount,s.receive_currency)}</strong></div>
        {high > low && <>
          <div className={styles.scale} aria-hidden="true"><i style={{left:position+"%"}}/></div>
          <div className={styles.line}><small>Low {formatMoney(s.lowest.recipient_amount)}</small>
            <small>High {formatMoney(s.highest.recipient_amount)}</small></div>
        </>}
        <small>{s.points} observations · Last {formatUtcDateTime(s.last.observed_at)}</small>
      </div>;
    })}
  </section>;
}
