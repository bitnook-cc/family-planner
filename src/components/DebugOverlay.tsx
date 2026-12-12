import { useState, useSyncExternalStore } from "react";
import { debugCount, debugDump, debugEnabled, debugEntries, debugSummary, subscribeDebug } from "../lib/debug";

let version = 0;
const subscribe = (listener: () => void) => subscribeDebug(() => { version += 1; listener(); });
const snapshot = () => version;

/** Floating diagnostics panel, rendered only when `?debug=1` is on. */
export function DebugOverlay() {
  if (!debugEnabled) return null;
  return <DebugPanel />;
}

function DebugPanel() {
  useSyncExternalStore(subscribe, snapshot, snapshot);
  const [open, setOpen] = useState(true);
  const [copied, setCopied] = useState(false);
  const entries = debugEntries();
  const summary = debugSummary(60_000).slice(0, 8);
  const requestsLastMinute = debugCount("request");

  if (!open) {
    return (
      <button className="debug-overlay debug-overlay-collapsed" onClick={() => setOpen(true)} type="button">
        debug · {requestsLastMinute} req/min
      </button>
    );
  }

  return (
    <section className="debug-overlay" aria-label="Debug log">
      <header>
        <strong>Debug</strong>
        <span>{requestsLastMinute} requests in the last minute</span>
        <button
          onClick={() => {
            void navigator.clipboard.writeText(debugDump()).then(() => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1500);
            });
          }}
          type="button"
        >
          {copied ? "Copied" : "Copy log"}
        </button>
        <button onClick={() => setOpen(false)} type="button">Hide</button>
      </header>
      <p className="debug-overlay-label">Busiest in the last minute</p>
      <ol className="debug-overlay-summary">
        {summary.map((row) => <li key={row.key}><b>{row.count}×</b> {row.key}</li>)}
      </ol>
      <p className="debug-overlay-label">Latest</p>
      <ol className="debug-overlay-log">
        {entries.slice(-14).reverse().map((entry, index) => (
          <li key={`${entry.at}-${index}`}>
            <time>{new Date(entry.at).toLocaleTimeString([], { hour12: false })}</time> {entry.category}: {entry.message}
          </li>
        ))}
      </ol>
    </section>
  );
}
