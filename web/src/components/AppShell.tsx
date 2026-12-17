"use client";
// Page layout: on a wide screen the chat is on the right; on a narrow screen
// two tabs switch between the comparison and the chat. Both stay mounted, so a
// running answer is not lost when the user switches tabs.
import { useState } from "react";
import { Dashboard } from "./Dashboard";
import { Chat } from "./Chat";
import styles from "./AppShell.module.css";

export function AppShell() {
  const [tab, setTab] = useState<"compare" | "chat">("compare");
  return (
    <div className={styles.shell} data-tab={tab}>
      <div className={styles.tabs} role="tablist" aria-label="View">
        <button type="button" role="tab" id="tab-compare" aria-selected={tab === "compare"} aria-controls="panel-compare" onClick={() => setTab("compare")}>
          Compare
        </button>
        <button type="button" role="tab" id="tab-chat" aria-selected={tab === "chat"} aria-controls="panel-chat" onClick={() => setTab("chat")}>
          Ask
        </button>
      </div>
      <div id="panel-compare" role="tabpanel" aria-labelledby="tab-compare" className={styles.main}>
        <Dashboard />
      </div>
      <aside id="panel-chat" role="tabpanel" aria-labelledby="tab-chat" className={styles.side}>
        <Chat />
      </aside>
    </div>
  );
}
