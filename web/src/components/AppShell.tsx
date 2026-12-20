"use client";
// Page layout: on a wide screen the chat is on the right; on a narrow screen
// two tabs switch between the comparison and the chat. Both stay mounted, so a
// running answer is not lost when the user switches tabs.
import { useState } from "react";
import { Dashboard } from "./Dashboard";
import type { CompareResponse } from "@/lib/types";
import { Chat } from "./Chat";
import { AppearancePicker } from "./AppearancePicker";
import styles from "./AppShell.module.css";

export function AppShell() {
  const [chatWidth, setChatWidth] = useState(33);
  const [tab, setTab] = useState<"compare" | "chat">("compare");
  const [comparison, setComparison] = useState<CompareResponse>();
  const [snapshot, setSnapshot] = useState("");
  return (
    <div className={styles.shell} data-tab={tab} style={{gridTemplateColumns: `minmax(0,1fr) clamp(340px, ${chatWidth}%, max(340px, 100% - 720px))`}}>
      <header className={styles.bar}>
        <h1>Reminx</h1>
        <nav aria-label="Dashboard">
          <a href="#compare">Compare</a>
          <a href="#markets">Markets</a>
          <a href="#sources">Sources</a>
        </nav>
        <div className={styles.tools}>
          <label className={styles.split}>Chat width
            <input type="range" min="25" max="45" value={chatWidth}
              onChange={e => setChatWidth(Number(e.target.value))}/>
          </label>
          {snapshot && <a className={styles.time} href="#sources" onClick={() => setTab("compare")}><span>Snapshot · </span>{snapshot}</a>}
          {process.env.NODE_ENV === "development" && <>
            <AppearancePicker setting="palette" />
            <AppearancePicker setting="font" />
          </>}
        </div>
      </header>
      <div className={styles.tabs} role="tablist" aria-label="View">
        <button type="button" role="tab" id="tab-compare" aria-selected={tab === "compare"} aria-controls="panel-compare" onClick={() => setTab("compare")}>
          Compare
        </button>
        <button type="button" role="tab" id="tab-chat" aria-selected={tab === "chat"} aria-controls="panel-chat" onClick={() => setTab("chat")}>
          Ask
        </button>
      </div>
      <div id="panel-compare" role="tabpanel" aria-labelledby="tab-compare" className={styles.main}>
        <Dashboard onSnapshot={setSnapshot} onComparison={setComparison} />
      </div>
      <aside id="panel-chat" role="tabpanel" aria-labelledby="tab-chat" className={styles.side}>
        <Chat comparison={comparison} onDashboard={() => {
          setTab("compare");
          window.scrollTo({top:0});
        }} />
      </aside>
    </div>
  );
}
