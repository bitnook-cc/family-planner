import { useState } from "react";
import { invokeCalendar } from "../../integrations/googleCalendar";
import { useHousehold } from "../household/HouseholdContext";
import { useGoogleCalendar } from "./GoogleCalendarContext";

export function CalendarSourcesPanel() {
  const { household, profiles } = useHousehold();
  const { connection, refresh } = useGoogleCalendar();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState("");
  async function save(calendarId: string, selected: boolean, profileIds: string[] = []) {
    if (!household) return;
    setBusy(true); setError(null);
    try { await invokeCalendar("setSource", { householdId: household.id, calendarId, selected, profileIds }); await refresh(); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Calendar source could not be saved."); }
    finally { setBusy(false); }
  }
  if (!connection?.connected) return null;
  return <div className="calendar-sources">
    <h4>Calendars shown in Homebase</h4><p>Combine writable and read-only calendars. Profile mappings apply when an event has no Homebase assignment.</p>
    {connection.connectionError ? <p role="alert">{connection.connectionError}</p> : null}
    {(connection.sources ?? []).map((source) => <fieldset key={source.id} disabled={busy}>
      <legend>{source.summary}{source.id === connection.defaultCalendarId ? " · default" : ""}</legend>
      <p>{source.accessRole === "reader" ? "Read-only" : "Writable"} · {source.ownedConnection ? "Your connection" : "Another household adult’s connection"}</p>
      <div className="source-profile-choices">{profiles.map((p) => <label key={p.id}><input type="checkbox" checked={source.profileIds.includes(p.id)} onChange={(e) => void save(source.id, true, e.target.checked ? [...source.profileIds, p.id] : source.profileIds.filter((id) => id !== p.id))} />{p.name}</label>)}</div>
      <button className="secondary-button" disabled={source.id === connection.defaultCalendarId} onClick={() => void save(source.id, false)} type="button">Remove from display</button>
    </fieldset>)}
    {connection.canManageCalendars ? <form onSubmit={(e) => { e.preventDefault(); void save(adding, true).then(() => setAdding("")); }}>
      <label><span>Add a calendar from your Google account</span><select value={adding} onChange={(e) => setAdding(e.target.value)}><option value="">Choose calendar</option>{connection.calendars.filter((c) => c.accessRole !== "freeBusyReader" && !connection.sources?.some((s) => s.id === c.id)).map((c) => <option value={c.id} key={c.id}>{c.summary} · {c.accessRole}</option>)}</select></label><button disabled={busy || !adding}>Show calendar</button>
    </form> : null}
    <p>To grant another adult access in Google Calendar itself, open Google’s calendar settings and add them under “Share with specific people”. This is separate from displaying the calendar in Homebase.</p>
    <a href="https://calendar.google.com/calendar/u/0/r/settings" target="_blank" rel="noreferrer">Open Google Calendar sharing settings</a>
    {error ? <p role="alert" className="settings-error">{error}</p> : null}
  </div>;
}
