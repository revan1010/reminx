"use client";
import type { Corridor } from "@/lib/types";
import { QUOTE_AMOUNTS } from "@/lib/types";
import { amountLabel, categoryText, countryName } from "@/lib/format";
import styles from "./Controls.module.css";

import type { Selection } from "@/lib/selection";

interface Props {
  corridors: Corridor[] | null;
  value: Selection;
  payInOptions: string[];
  payOutOptions: string[];
  onChange: (next: Selection) => void;
}

export function Controls({ corridors, value, payInOptions, payOutOptions, onChange }: Props) {
  const sorted = [...(corridors ?? [])].sort((a, b) =>
    countryName(a.destination_country).localeCompare(countryName(b.destination_country)),
  );
  const set = (patch: Partial<Selection>) => onChange({ ...value, ...patch });
  return (
    <form className={styles.controls} onSubmit={(e) => e.preventDefault()} aria-label="Choose a transfer">
      <label className={styles.field}>
        <span>Send from the US to</span>
        <select
          value={value.corridor}
          disabled={!corridors}
          onChange={(e) => set({ corridor: e.target.value, payIn: "", payOut: "" })}
        >
          {!corridors && <option value={value.corridor}>Loading…</option>}
          {sorted.map((c) => (
            <option key={c.code} value={c.code}>
              {countryName(c.destination_country)} ({c.destination_currency})
            </option>
          ))}
        </select>
      </label>
      <label className={styles.field}>
        <span>Amount you send</span>
        <select value={value.amount} onChange={(e) => set({ amount: e.target.value })}>
          {QUOTE_AMOUNTS.map((a) => (
            <option key={a} value={a}>
              {amountLabel(a)}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.field}>
        <span>You pay with</span>
        <select value={value.payIn} onChange={(e) => set({ payIn: e.target.value })}>
          <option value="">Any method</option>
          {withSelected(payInOptions, value.payIn).map((c) => (
            <option key={c} value={c}>
              {categoryText(c)}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.field}>
        <span>They receive by</span>
        <select value={value.payOut} onChange={(e) => set({ payOut: e.target.value })}>
          <option value="">Any method</option>
          {withSelected(payOutOptions, value.payOut).map((c) => (
            <option key={c} value={c}>
              {categoryText(c)}
            </option>
          ))}
        </select>
      </label>
    </form>
  );
}

function withSelected(options: string[], selected: string): string[] {
  return selected && !options.includes(selected) ? [...options, selected] : options;
}
