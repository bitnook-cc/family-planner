import { useState } from "react";
import { supabase } from "../../integrations/supabase/client";
import { useHousehold } from "./HouseholdContext";

export function HouseholdPreferences() {
  const { household, refresh } = useHousehold();
  const [timezone, setTimezone] = useState(household?.timezone ?? "Australia/Sydney");
  const [weekStart, setWeekStart] = useState(household?.weekStart ?? 1);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  return <section className="panel settings-section household-preferences"><h3>Household time and calendar</h3>
    <form onSubmit={(e) => { e.preventDefault(); void (async () => {
      if (!household || !supabase) return;
      setBusy(true); setMessage("");
      try {
        new Intl.DateTimeFormat("en", { timeZone: timezone }).format(new Date());
        const { error } = await supabase.from("households").update({ timezone, week_start: weekStart }).eq("id", household.id);
        if (error) throw error;
        await refresh(); setMessage("Household preferences saved.");
      } catch { setMessage("Could not save. Use a valid timezone such as Australia/Sydney."); }
      finally { setBusy(false); }
    })(); }}>
      <label><span>Timezone</span><input required list="household-timezones" value={timezone} onChange={(e) => setTimezone(e.target.value)} /></label>
      <datalist id="household-timezones">{Intl.supportedValuesOf("timeZone").map((zone) => <option key={zone} value={zone} />)}</datalist>
      <label><span>Week starts on</span><select value={weekStart} onChange={(e) => setWeekStart(Number(e.target.value))}><option value={1}>Monday</option><option value={0}>Sunday</option></select></label>
      <button disabled={busy || !navigator.onLine}>Save preferences</button>
    </form><p role="status">{message}</p>
  </section>;
}
