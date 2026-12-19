"use client";
// Step 6d: chat with the Reminx agent (POST /v1/agent/chat, SSE).
import { useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { streamChat, type ChatEvent } from "@/lib/sse";
import {
  buildHistory,
  errorFrom,
  chatErrorText,
  exampleQuestions,
  MAX_QUESTION_CHARS,
  questionsLeft,
  toolText,
  type Turn,
} from "@/lib/chat";
import { useUrlSelection, DEFAULT_SELECTION } from "@/lib/selection";
import type { CompareResponse } from "@/lib/types";
import { amountLabel, countryInSentence, chainName, formatMoney, formatRate, venueName } from "@/lib/format";
import styles from "./Chat.module.css";

interface Props {
  comparison?: CompareResponse;
  stream?: typeof streamChat; // tests pass a fake
}

export function Chat({ stream = streamChat, comparison }: Props) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [announce, setAnnounce] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const nextId = useRef(1);
  const logRef = useRef<HTMLDivElement>(null);
  const sel = useUrlSelection() ?? DEFAULT_SELECTION;
  const busy = turns.some((t) => t.status === "streaming");
  const left = questionsLeft(turns);
  const examples = exampleQuestions(countryInSentence(sel.corridor.slice(3)), amountLabel(sel.amount));

  // Keep the newest text in view.
  const lastAnswer = turns.at(-1)?.answer;
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns.length, lastAnswer]);

  // Stop a running answer when the panel goes away.
  useEffect(() => () => abortRef.current?.abort(), []);

  const update = (id: number, patch: (t: Turn) => Partial<Turn>) =>
    setTurns((all) => all.map((t) => (t.id === id ? { ...t, ...patch(t) } : t)));

  async function ask(text: string) {
    const question = text.trim().slice(0, MAX_QUESTION_CHARS);
    if (!question || busy || left === 0) return;
    const id = nextId.current++;
    const messages = buildHistory(turns, question);
    setTurns((all) => [...all, { id, question, answer: "", status: "streaming", tool: null, error: null, meta: null }]);
    setDraft("");
    setAnnounce("Answer started.");
    const ac = new AbortController();
    abortRef.current = ac;
    const onEvent = (ev: ChatEvent) => {
      if (ev.kind === "tool") update(id, () => ({ tool: ev.status === "start" ? ev.name : null }));
      else if (ev.kind === "text") update(id, (t) => ({ answer: t.answer + ev.text, tool: null }));
      else if (ev.kind === "done")
        update(id, () => ({ answer: ev.text, status: "done", tool: null, meta: { seconds: ev.seconds, model: ev.model } }));
      else if (ev.kind === "fallback") update(id, () => ({ answer: ev.text, status: "fallback", tool: null }));
      else if (ev.kind === "error") update(id, () => ({ status: "error", tool: null, error: chatErrorText(ev.code) }));
    };
    try {
      const last = await stream(messages, { signal: ac.signal, onEvent });
      setAnnounce(last.kind === "error" ? "The answer failed." : "Answer ready.");
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") {
        update(id, () => ({ status: "stopped", tool: null }));
        setAnnounce("Answer stopped.");
      } else {
        update(id, () => ({ status: "error", tool: null, error: errorFrom(e) }));
        setAnnounce("The answer failed.");
      }
    } finally {
      if (abortRef.current === ac) abortRef.current = null;
    }
  }

  function newChat() {
    abortRef.current?.abort();
    setTurns([]);
    setDraft("");
  }

  return (
    <section className={styles.chat} aria-labelledby="chat-title">
      <div className={styles.head}>
        <h2 id="chat-title" className={styles.h2}>Ask Reminx</h2>
        {turns.length > 0 && (
          <button type="button" className={styles.linkButton} onClick={newChat}>
            New chat
          </button>
        )}
      </div>
      <div className={styles.log} ref={logRef} role="log" aria-label="Chat messages">
        {turns.length === 0 && (
          <div className={styles.welcome}>
            <p>Ask about sending {amountLabel(sel.amount)} to {countryInSentence(sel.corridor.slice(3))}.</p>
            <ul className={styles.examples} aria-label="Example questions">
              {examples.map((q) => (
                <li key={q}>
                  <button type="button" onClick={() => ask(q)} disabled={busy}>
                    {q}
                  </button>
                </li>
              ))}
            </ul>
            {comparison && <Breakdown data={comparison} />}
          </div>
        )}
        {turns.map((t) => (
          <article key={t.id} className={styles.turn}>
            <p className={styles.question}>
              <span className={styles.sr}>You asked: </span>
              {t.question}
            </p>
            <div className={styles.answer}>
              <span className={styles.sr}>Reminx answered: </span>
              {t.status === "fallback" && (
                <p className={styles.note}>The AI model is not available. These are the plain results, without AI text.</p>
              )}
              {t.answer && (
                <div className={styles.markdown}>
                  <Markdown
                    remarkPlugins={[remarkGfm]}
                    skipHtml
                    disallowedElements={["img"]}
                    components={{
                      // Wide tables scroll inside the chat instead of breaking the layout.
                      table: ({ children }) => (
                        <div className={styles.tableScroll} tabIndex={0} role="region" aria-label="Table">
                          <table>{children}</table>
                        </div>
                      ),
                      a: ({ href, children }) => (
                        <a href={href} target="_blank" rel="noopener noreferrer nofollow">
                          {children}
                        </a>
                      ),
                    }}
                  >
                    {t.answer}
                  </Markdown>
                </div>
              )}
              {t.status === "streaming" && (
                <p className={styles.status}>{t.tool ? toolText(t.tool) : t.answer ? "" : "Thinking…"}</p>
              )}
              {t.status === "stopped" && <p className={styles.note}>Stopped.</p>}
              {t.status === "error" && <p className={styles.error}>{t.error}</p>}
              {t.meta && (
                <p className={styles.meta}>
                  Answer in {t.meta.seconds.toFixed(0)} s{t.meta.model ? ` by ${modelName(t.meta.model)}` : ""}. Check
                  important numbers in the table.
                </p>
              )}
            </div>
          </article>
        ))}
      </div>
      <p className={styles.sr} aria-live="polite">{announce}</p>
      {left === 0 ? (
        <p className={styles.note}>
          This chat has reached {turns.length} questions.{" "}
          <button type="button" className={styles.linkButton} onClick={newChat}>Start a new chat</button>
        </p>
      ) : (
        <form
          className={styles.form}
          onSubmit={(e) => {
            e.preventDefault();
            void ask(draft);
          }}
        >
          <label htmlFor="chat-input" className={styles.sr}>Your question</label>
          <textarea
            id="chat-input"
            value={draft}
            maxLength={MAX_QUESTION_CHARS}
            rows={1}
            placeholder={turns.length ? "Ask a follow-up" : "Ask a question"}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void ask(draft);
              }
            }}
          />
          {busy ? (
            <button type="button" onClick={() => abortRef.current?.abort()}>Stop</button>
          ) : (
            <button type="submit" aria-label="Send" disabled={!draft.trim()}>→</button>
          )}
        </form>
      )}
      <p className={styles.privacy}>
        Questions go to Anthropic (Claude) to make the answer. Do not type personal data. The chat can make mistakes.
      </p>
    </section>
  );
}

function modelName(model: string): string {
  const m = /^claude-([a-z]+)-(\d+)-(\d+)/.exec(model);
  return m ? `Claude ${m[1]!.charAt(0).toUpperCase()}${m[1]!.slice(1)} ${m[2]}.${m[3]}` : model;
}

function Breakdown({ data }: { data: CompareResponse }) {
  const route = data.routes?.results[0];
  const sell = route?.legs.find(leg => leg.leg === "offramp");
  if (!route || !sell) return null;
  const quote = data.results[0]?.quote;
  return (
    <div className={styles.breakdown}>
      <h3>Top routes by effective rate</h3>
      <div><span>{route.asset} · {chainName(route.chain)}<small>Pay {formatMoney(route.sender_total, "USD")}</small></span><b>{formatMoney(route.recipient_amount, sell.out_currency)}</b></div>
      {quote && <div><span>{quote.provider_name} · Direct<small>Pay {formatMoney(quote.sender_total, quote.send_currency)}</small></span><b>{formatMoney(quote.recipient_amount, quote.receive_currency)}</b></div>}
      <details open>
        <summary>{venueName(sell.venue)} conversion</summary>
        <div>Sell <b>{formatMoney(sell.in_amount, sell.in_currency)}</b></div>
        <div>Exchange rate <b>{formatRate(sell.rate)} {sell.out_currency}</b></div>
        <div>Off-ramp fee <b>{formatMoney(sell.fee, sell.fee_currency)}</b></div>
        <div>Net payout <b>{formatMoney(sell.out_amount, sell.out_currency)}</b></div>
      </details>
      <p>Estimated from the best bid. It can change before you sell. {sell.checked_on ? `Fee checked ${sell.checked_on}.` : "Fee date unknown."}</p>
    </div>
  );
}
