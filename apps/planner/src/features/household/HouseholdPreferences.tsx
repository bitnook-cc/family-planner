import { useState } from "react";
import { Clock3 } from "lucide-react";
import { supabase } from "../../integrations/supabase/client";
import { SettingsCard, SettingsStatus } from "../settings/SettingsCard";
import { useHousehold } from "./HouseholdContext";

export function HouseholdPreferences() {
  const { household, refresh } = useHousehold();
  const [timezone, setTimezone] = useState(household?.timezone ?? "Australia/Sydney");
  const [weekStart, setWeekStart] = useState(household?.weekStart ?? 1);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <SettingsCard
      className="household-preferences"
      description="Times and weeks across the planner follow these."
      icon={<Clock3 size={20} />}
      title="Time and calendar" tone="calendar"
      titleId="household-time-title"
    >
      <form onSubmit={(e) => { e.preventDefault(); void (async () => {
        if (!household || !supabase) { setMessage({ text: "Connect Supabase to save household preferences.", error: true }); return; }
        setBusy(true); setMessage(null);
        try {
          new Intl.DateTimeFormat("en", { timeZone: timezone }).format(new Date());
          const { error } = await supabase.from("households").update({ timezone, week_start: weekStart }).eq("id", household.id);
          if (error) throw error;
          await refresh(); setMessage({ text: "Household preferences saved.", error: false });
        } catch { setMessage({ text: "Could not save. Use a valid timezone such as Australia/Sydney.", error: true }); }
        finally { setBusy(false); }
      })(); }}>
        <div className="form-row">
          <label className="field"><span>Timezone</span><input required list="household-timezones" value={timezone} onChange={(e) => setTimezone(e.target.value)} /></label>
          <label className="field"><span>Week starts on</span><select value={weekStart} onChange={(e) => setWeekStart(Number(e.target.value))}><option value={1}>Monday</option><option value={0}>Sunday</option></select></label>
        </div>
        <datalist id="household-timezones">{Intl.supportedValuesOf("timeZone").map((zone) => <option key={zone} value={zone} />)}</datalist>
        <div className="settings-actions">
          <button className="btn" disabled={busy || !navigator.onLine} type="submit">{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
      <SettingsStatus error={message?.error} message={message?.text ?? null} />
    </SettingsCard>
  );
}
