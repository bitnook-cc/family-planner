import { useState } from "react";
import { supabase } from "../../integrations/supabase/client";
import { useHousehold } from "../household/HouseholdContext";
export function TravelSettings() {
  const { household, refresh } = useHousehold();
  const [enabled, setEnabled] = useState(household?.travelEnabled ?? false);
  const [buffer, setBuffer] = useState(household?.travelBufferMinutes ?? 10);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  return <section className="panel settings-section household-preferences"><h3>Travel and leave-by times</h3>
    <p>Driving estimates start at <strong>{household?.weatherLocation?.name ?? "your household location (not set)"}</strong>, not your phone’s position or the previous event. Check that this is the correct departure point in location settings.</p>
    <p>Opting in sends that location and upcoming event addresses to Google Routes. The Routes API must be enabled for the server Maps key and may incur charges. Homebase applies a shared request budget; Google Cloud quotas remain the billing safeguard.</p>
    <form onSubmit={(e) => { e.preventDefault(); void (async () => {
      if (!household || !supabase) { setMessage("Connect Supabase to save household travel settings."); return; }
      setBusy(true); setMessage("");
      try {
        const { error } = await supabase.from("households").update({ travel_enabled: enabled, travel_buffer_minutes: buffer }).eq("id", household.id);
        if (error) throw error;
        await refresh(); setMessage("Travel preferences saved. Enable time-to-leave notifications separately on each phone.");
      } catch { setMessage("Could not save travel preferences. Check your connection and database update."); }
      finally { setBusy(false); }
    })(); }}>
      <label className="inline-checkbox"><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />Enable driving estimates</label>
      <label>Extra time before arrival (minutes)<input type="number" min={0} max={120} required value={buffer} onChange={(e) => setBuffer(Number(e.target.value))} /></label>
      <button disabled={busy || !navigator.onLine || (enabled && !household?.weatherLocation)} type="submit">{busy ? "Saving…" : "Save travel preferences"}</button>
    </form><p role="status">{message}</p>
  </section>;
}
