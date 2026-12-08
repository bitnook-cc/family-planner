import { useState } from "react";
import { Car } from "lucide-react";
import { supabase } from "../../integrations/supabase/client";
import { useHousehold } from "../household/HouseholdContext";
import { SettingsCard, SettingsStatus } from "../settings/SettingsCard";

export function TravelSettings() {
  const { household, refresh } = useHousehold();
  const [enabled, setEnabled] = useState(household?.travelEnabled ?? false);
  const [buffer, setBuffer] = useState(household?.travelBufferMinutes ?? 10);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const origin = household?.weatherLocation?.name;
  return (
    <SettingsCard
      className="travel-settings"
      description="Driving estimates for events with an address, using Google Routes."
      icon={<Car size={20} />}
      title="Leave-by times" tone="tasks"
      titleId="travel-settings-title"
    >
      <form onSubmit={(e) => { e.preventDefault(); void (async () => {
        if (!household || !supabase) { setMessage({ text: "Connect Supabase to save household travel settings.", error: true }); return; }
        setBusy(true); setMessage(null);
        try {
          const { error } = await supabase.from("households").update({ travel_enabled: enabled, travel_buffer_minutes: buffer }).eq("id", household.id);
          if (error) throw error;
          await refresh(); setMessage({ text: "Travel preferences saved. Turn on leave-time alerts on each phone.", error: false });
        } catch { setMessage({ text: "Could not save travel preferences. Check your connection and try again.", error: true }); }
        finally { setBusy(false); }
      })(); }}>
        <div className="setting-row">
          <div className="setting-row-text">
            <strong id="travel-enabled-label">Driving estimates</strong>
            <small>{origin ? `From ${origin}` : "Set a home location first"}</small>
          </div>
          <button
            aria-checked={enabled}
            aria-labelledby="travel-enabled-label"
            className="switch"
            onClick={() => setEnabled(!enabled)}
            role="switch"
            type="button"
          />
        </div>
        <label className="field buffer-field">
          <span>Extra minutes before arrival</span>
          <input inputMode="numeric" type="number" min={0} max={120} required value={buffer} onChange={(e) => setBuffer(Number(e.target.value))} />
        </label>
        {enabled ? <p className="field-hint">Sends the home location and event addresses to Google, which may incur Maps charges.</p> : null}
        <div className="settings-actions">
          <button className="btn" disabled={busy || !navigator.onLine || (enabled && !origin)} type="submit">{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
      <SettingsStatus error={message?.error} message={message?.text ?? null} />
    </SettingsCard>
  );
}
