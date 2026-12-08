import { useState } from "react";
import { HardDrive, Trash2 } from "lucide-react";
import { ConfirmButton, SettingsCard, SettingsStatus } from "./SettingsCard";

export function DeviceCacheSettings() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  async function clear() {
    setBusy(true);
    setMessage(null);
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
  return (
    <SettingsCard
      className="cache-settings"
      description="Offline copies of household data and shopping suggestions."
      icon={<HardDrive size={20} />}
      title="Data on this device"
      titleId="device-cache-title"
    >
      <div className="settings-actions">
        <ConfirmButton
          confirmHint="Sign-in and the settings PIN stay. The app will reload."
          confirmLabel="Tap again to clear"
          disabled={busy}
          icon={<Trash2 size={17} aria-hidden="true" />}
          onConfirm={clear}
        >
          Clear cached data
        </ConfirmButton>
      </div>
      <SettingsStatus error message={message} />
    </SettingsCard>
  );
}
