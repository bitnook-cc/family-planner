import { useState } from "react";

export function DeviceCacheSettings() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function clear() {
    if (!window.confirm("Clear cached household data and shopping suggestions on this browser? Google login and your settings PIN stay in place. Unsynced reminder acknowledgements are retained.")) return;
    setBusy(true);
    try {
      for (const key of Object.keys(localStorage)) {
        // Also clear the inert preference left by the retired picture mode.
        if (key.startsWith("homebase:bootstrap:") || key.startsWith("homebase:calendar-setup:") || key.startsWith("homebase:responsibilities:") || key.startsWith("homebase:reminders:") || key.startsWith("family-planner.shopping-history.") || key === "homebase.picture-mode.v1") localStorage.removeItem(key);
      }
      for (const name of ["family-planner", "family-planner-shopping"]) {
        await new Promise<void>((resolve, reject) => {
          const request = indexedDB.deleteDatabase(name);
          request.onsuccess = () => resolve();
          request.onerror = request.onblocked = () => reject(new Error("Close other Homebase tabs and retry."));
        });
      }
      window.location.reload();
    } catch { setMessage("Cached data could not be cleared. Close other Homebase tabs and retry."); setBusy(false); }
  }
  return <section className="panel settings-section"><h3>Cached data on this device</h3><p>Household data and shopping suggestions are isolated by household. Cached reads remain available after a temporary outage. Clear them before handing this browser to someone else.</p><button className="secondary-button" disabled={busy} onClick={() => void clear()} type="button">Clear cached data</button><p role="status">{message}</p></section>;
}
